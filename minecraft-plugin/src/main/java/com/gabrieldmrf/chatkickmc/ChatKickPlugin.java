package com.gabrieldmrf.chatkickmc;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.entity.Player;
import org.bukkit.scheduler.BukkitTask;
import org.bukkit.plugin.java.JavaPlugin;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.concurrent.atomic.AtomicBoolean;

public final class ChatKickPlugin extends JavaPlugin implements CommandExecutor, TabCompleter {
    private static final Pattern LINK_CODE = Pattern.compile("^[A-HJ-NP-Z2-9]{6}$");

    private HttpClient httpClient;
    private URI apiBaseUri;
    private String apiSecret;
    private final Map<UUID, LinkWatch> linkWatches = new HashMap<>();

    @Override
    public void onEnable() {
        saveDefaultConfig();
        if (!loadSettings()) {
            getServer().getPluginManager().disablePlugin(this);
            return;
        }

        var linkCommand = getCommand("kicklink");
        var chatCommand = getCommand("kchat");
        if (linkCommand == null || chatCommand == null) {
            getLogger().severe("The kicklink or kchat command is missing from plugin.yml.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }
        linkCommand.setExecutor(this);
        linkCommand.setTabCompleter(this);
        chatCommand.setExecutor(this);
        chatCommand.setTabCompleter(this);
        httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    @Override
    public void onDisable() {
        for (LinkWatch watch : linkWatches.values()) {
            if (watch.task != null) {
                watch.task.cancel();
            }
        }
        linkWatches.clear();
        apiSecret = null;
        httpClient = null;
    }

    private boolean loadSettings() {
        String configuredUrl = getConfig().getString("api-base-url", "").trim();
        String configuredSecret = getConfig().getString("api-secret-key", "").trim();
        if (configuredSecret.isEmpty()) {
            getLogger().severe("Set api-secret-key in plugins/ChatKickMC/config.yml.");
            return false;
        }

        try {
            URI parsed = URI.create(configuredUrl.endsWith("/") ? configuredUrl : configuredUrl + "/");
            if (!"https".equalsIgnoreCase(parsed.getScheme())
                    || parsed.getHost() == null
                    || parsed.getUserInfo() != null
                    || parsed.getQuery() != null
                    || parsed.getFragment() != null) {
                getLogger().severe("api-base-url must be an HTTPS origin, for example https://chatkickmc.vercel.app.");
                return false;
            }
            apiBaseUri = parsed;
        } catch (IllegalArgumentException exception) {
            getLogger().severe("api-base-url is not a valid URL.");
            return false;
        }

        apiSecret = configuredSecret;
        return true;
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (command.getName().equalsIgnoreCase("kchat")) {
            sendChat(sender, label, args, 0);
            return true;
        }
        if (args.length == 0) {
            sendHelp(sender, label);
            return true;
        }

        switch (args[0].toLowerCase(Locale.ROOT)) {
            case "link" -> requestLink(sender, label);
            case "chat" -> sendChat(sender, label, args, 1);
            default -> sendHelp(sender, label);
        }
        return true;
    }

    @Override
    public List<String> onTabComplete(
            CommandSender sender,
            Command command,
            String alias,
            String[] args
    ) {
        if (!command.getName().equalsIgnoreCase("kicklink") || args.length != 1) {
            return List.of();
        }

        String input = args[0].toLowerCase(Locale.ROOT);
        List<String> completions = new ArrayList<>(2);
        if (sender.hasPermission("chatkickmc.link") && "link".startsWith(input)) {
            completions.add("link");
        }
        if (sender.hasPermission("chatkickmc.chat") && "chat".startsWith(input)) {
            completions.add("chat");
        }
        return completions;
    }

    private void requestLink(CommandSender sender, String label) {
        if (!sender.hasPermission("chatkickmc.link")) {
            sender.sendMessage(Component.text("No tienes permiso para vincular tu cuenta.", NamedTextColor.RED));
            return;
        }
        if (!(sender instanceof Player player)) {
            sender.sendMessage(Component.text("Este comando solo puede usarlo un jugador.", NamedTextColor.RED));
            return;
        }

        String mcUuid = player.getUniqueId().toString();
        String mcUsername = player.getName();
        player.sendMessage(Component.text("Comprobando tu vinculación con Kick...", NamedTextColor.GRAY));
        runPlayerTask(player, () -> {
            JsonObject statusPayload = new JsonObject();
            statusPayload.addProperty("mcUuid", mcUuid);
            HttpResponse<String> statusResponse = postJson("api/mc/plugin-status", statusPayload);
            if (statusResponse.statusCode() != 200) {
                return apiFailure("No se pudo comprobar la vinculación", statusResponse);
            }

            JsonObject status = JsonParser.parseString(statusResponse.body()).getAsJsonObject();
            if (status.has("linked") && status.get("linked").getAsBoolean()) {
                String kickUsername = status.has("kickUsername") && !status.get("kickUsername").isJsonNull()
                        ? status.get("kickUsername").getAsString()
                        : "Kick";
                return Component.text(
                        "Ya estás vinculado a Kick como " + kickUsername + ". Usa /kchat <mensaje> para escribir.",
                        NamedTextColor.GREEN
                );
            }

            JsonObject payload = new JsonObject();
            payload.addProperty("mcUuid", mcUuid);
            payload.addProperty("mcUsername", mcUsername);

            HttpResponse<String> response = postJson("api/mc/request-code", payload);
            if (response.statusCode() != 201) {
                return apiFailure("No se pudo generar el código", response);
            }

            JsonObject result = JsonParser.parseString(response.body()).getAsJsonObject();
            String code = result.has("code") ? result.get("code").getAsString() : "";
            if (!LINK_CODE.matcher(code).matches()) {
                return Component.text("La API devolvió un código inválido. Contacta al administrador.", NamedTextColor.RED);
            }

            getServer().getScheduler().runTask(this, () -> startLinkWatch(player));
            String link = apiBaseUri.resolve("?code=" + code).toString();
            Component clickableLink = Component.text(link, NamedTextColor.AQUA)
                    .clickEvent(ClickEvent.openUrl(link));
            return Component.text("Tu código: " + code, NamedTextColor.GREEN)
                    .append(Component.newline())
                    .append(Component.text("Haz clic para vincular tu cuenta de Kick: ", NamedTextColor.GRAY))
                    .append(clickableLink);
        });
    }

    private void sendChat(CommandSender sender, String label, String[] args, int messageStart) {
        if (!sender.hasPermission("chatkickmc.chat")) {
            sender.sendMessage(Component.text("No tienes permiso para enviar mensajes.", NamedTextColor.RED));
            return;
        }
        if (!(sender instanceof Player player)) {
            sender.sendMessage(Component.text("Este comando solo puede usarlo un jugador.", NamedTextColor.RED));
            return;
        }
        if (args.length <= messageStart) {
            String usage = messageStart == 0
                    ? "Uso: /" + label + " <mensaje>"
                    : "Uso: /" + label + " chat <mensaje>";
            sender.sendMessage(Component.text(usage, NamedTextColor.YELLOW));
            return;
        }

        String message = String.join(" ", Arrays.copyOfRange(args, messageStart, args.length)).trim();
        if (message.isEmpty() || message.length() > 400 || message.contains("\n") || message.contains("\r")) {
            sender.sendMessage(Component.text("El mensaje debe tener entre 1 y 400 caracteres.", NamedTextColor.RED));
            return;
        }

        String mcUuid = player.getUniqueId().toString();
        player.sendMessage(Component.text("Enviando mensaje a Kick...", NamedTextColor.GRAY));
        runPlayerTask(player, () -> {
            JsonObject payload = new JsonObject();
            payload.addProperty("mcUuid", mcUuid);
            payload.addProperty("message", message);

            HttpResponse<String> response = postJson("api/kick/send", payload);
            if (response.statusCode() != 200) {
                return apiFailure("No se pudo enviar el mensaje", response);
            }
            JsonObject result = JsonParser.parseString(response.body()).getAsJsonObject();
            String kickUsername = result.has("kickUsername")
                    ? result.get("kickUsername").getAsString()
                    : "Kick";
            return Component.text(
                    "Enviado como " + kickUsername + ": " + message,
                    NamedTextColor.GREEN
            );
        });
    }

    private HttpResponse<String> postJson(String path, JsonObject payload)
            throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder(apiBaseUri.resolve(path))
                .timeout(Duration.ofSeconds(20))
                .header("Authorization", "Bearer " + apiSecret)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(
                        payload.toString(),
                        StandardCharsets.UTF_8
                ))
                .build();
        return httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    }

    private Component apiFailure(String action, HttpResponse<String> response) {
        String reason = "HTTP " + response.statusCode();
        try {
            JsonObject body = JsonParser.parseString(response.body()).getAsJsonObject();
            if (body.has("error") && body.get("error").isJsonPrimitive()) {
                reason = body.get("error").getAsString();
            }
            if (body.has("providerStatus") && body.get("providerStatus").isJsonPrimitive()) {
                reason += " (Kick HTTP " + body.get("providerStatus").getAsInt() + ")";
            }
            if (body.has("providerMessage") && body.get("providerMessage").isJsonPrimitive()) {
                reason += ": " + body.get("providerMessage").getAsString();
            }
        } catch (RuntimeException ignored) {
            // Keep the HTTP status when the API response is not JSON.
        }
        return Component.text(action + ": " + reason, NamedTextColor.RED);
    }

    private void startLinkWatch(Player player) {
        UUID playerId = player.getUniqueId();
        LinkWatch previous = linkWatches.remove(playerId);
        if (previous != null && previous.task != null) {
            previous.task.cancel();
        }

        LinkWatch watch = new LinkWatch(player);
        watch.task = getServer().getScheduler().runTaskTimer(this, () -> checkLinkStatus(watch), 100L, 100L);
        linkWatches.put(playerId, watch);
    }

    private void checkLinkStatus(LinkWatch watch) {
        if (!watch.player.isOnline()) {
            stopLinkWatch(watch);
            return;
        }
        if (watch.checks++ >= 120) {
            stopLinkWatch(watch);
            watch.player.sendMessage(Component.text(
                    "No se completó la vinculación a tiempo. Usa /kicklink link para generar otro código.",
                    NamedTextColor.YELLOW
            ));
            return;
        }
        if (!watch.checking.compareAndSet(false, true)) {
            return;
        }

        getServer().getScheduler().runTaskAsynchronously(this, () -> {
            try {
                JsonObject payload = new JsonObject();
                payload.addProperty("mcUuid", watch.player.getUniqueId().toString());
                HttpResponse<String> response = postJson("api/mc/plugin-status", payload);
                if (response.statusCode() == 401) {
                    getServer().getScheduler().runTask(this, () -> {
                        stopLinkWatch(watch);
                        if (watch.player.isOnline()) {
                            watch.player.sendMessage(Component.text(
                                    "No se pudo comprobar la vinculación: la API rechazó la clave del plugin.",
                                    NamedTextColor.RED
                            ));
                        }
                    });
                    return;
                }
                if (response.statusCode() != 200) {
                    getLogger().warning("Could not check link status (HTTP " + response.statusCode() + ").");
                    return;
                }

                JsonObject result = JsonParser.parseString(response.body()).getAsJsonObject();
                if (result.has("linked") && result.get("linked").getAsBoolean()) {
                    String kickUsername = result.has("kickUsername") && !result.get("kickUsername").isJsonNull()
                            ? result.get("kickUsername").getAsString()
                            : "Kick";
                    getServer().getScheduler().runTask(this, () -> {
                        stopLinkWatch(watch);
                        if (watch.player.isOnline()) {
                            watch.player.sendMessage(Component.text(
                                    "¡Vinculación exitosa! Conectado como " + kickUsername + ". Ya puedes usar /kicklink chat <mensaje>.",
                                    NamedTextColor.GREEN
                            ));
                        }
                    });
                }
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                getLogger().warning("Link status check was interrupted.");
            } catch (IOException | RuntimeException exception) {
                getLogger().warning("Could not check ChatKickMC link status: " + exception.getMessage());
            } finally {
                watch.checking.set(false);
            }
        });
    }

    private void stopLinkWatch(LinkWatch watch) {
        UUID playerId = watch.player.getUniqueId();
        if (linkWatches.remove(playerId, watch) && watch.task != null) {
            watch.task.cancel();
        }
    }

    private void runPlayerTask(Player player, ApiTask task) {
        getServer().getScheduler().runTaskAsynchronously(this, () -> {
            Component result;
            try {
                result = task.run();
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                result = Component.text("La solicitud fue interrumpida.", NamedTextColor.RED);
            } catch (IOException | RuntimeException exception) {
                getLogger().warning("ChatKickMC API request failed: " + exception.getMessage());
                result = Component.text("No se pudo conectar con ChatKickMC. Inténtalo más tarde.", NamedTextColor.RED);
            }

            Component message = result;
            getServer().getScheduler().runTask(this, () -> {
                if (player.isOnline()) {
                    player.sendMessage(message);
                }
            });
        });
    }

    private void sendHelp(CommandSender sender, String label) {
        sender.sendMessage(Component.text("/" + label + " link", NamedTextColor.YELLOW)
                .append(Component.text(" - vincula tu cuenta de Kick", NamedTextColor.GRAY)));
        sender.sendMessage(Component.text("/" + label + " chat <mensaje>", NamedTextColor.YELLOW)
                .append(Component.text(" - envía un mensaje al chat del streamer", NamedTextColor.GRAY)));
        sender.sendMessage(Component.text("/kchat <mensaje> (alias /kc)", NamedTextColor.YELLOW)
                .append(Component.text(" - atajo para enviar un mensaje", NamedTextColor.GRAY)));
    }

    @FunctionalInterface
    private interface ApiTask {
        Component run() throws IOException, InterruptedException;
    }

    private static final class LinkWatch {
        private final Player player;
        private final AtomicBoolean checking = new AtomicBoolean();
        private int checks;
        private BukkitTask task;

        private LinkWatch(Player player) {
            this.player = player;
        }
    }
}
