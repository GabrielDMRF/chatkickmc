"use client";

import { useCallback, useEffect, useState } from "react";

type Account = {
  active: boolean;
  mcUsername: string;
  kickUsername: string;
  profilePicture: string | null;
};

function Icon({
  name,
  className = "h-5 w-5",
}: {
  name: "bolt" | "link" | "shield" | "check" | "arrow" | "unlink" | "loader";
  className?: string;
}) {
  const common = {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  switch (name) {
    case "bolt":
      return <svg {...common}><path d="m13 2-3 8h7l-6 12 1-9H5l8-11Z" /></svg>;
    case "link":
      return <svg {...common}><path d="M10 13a5 5 0 0 0 7.07 0l3-3A5 5 0 0 0 13 2.93l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.07 0l-3 3A5 5 0 0 0 11 21.07l1.71-1.71" /></svg>;
    case "shield":
      return <svg {...common}><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></svg>;
    case "check":
      return <svg {...common}><path d="m5 12 4 4L19 6" /></svg>;
    case "arrow":
      return <svg {...common}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
    case "unlink":
      return <svg {...common}><path d="m10 13 4-4M7 17l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M17 7l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 1) scale(.92)" /></svg>;
    case "loader":
      return <svg {...common} className={`${className} animate-spin`}><circle cx="12" cy="12" r="9" strokeOpacity=".25" /><path d="M21 12a9 9 0 0 0-9-9" /></svg>;
  }
}

export default function Home() {
  const [code, setCode] = useState("");
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [unlinking, setUnlinking] = useState(false);
  const [message, setMessage] = useState("");

  const loadAccount = useCallback(async () => {
    try {
      const response = await fetch("/api/mc/status", { cache: "no-store" });
      if (!response.ok) throw new Error("No se pudo consultar el estado de la cuenta.");
      const data = (await response.json()) as Account;
      setAccount(data.active ? data : null);
    } catch {
      setMessage("No se pudo consultar el estado. Actualiza la página para volver a intentarlo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setCode(params.get("code")?.trim().toUpperCase() ?? "");
    if (params.get("error")) setMessage("Kick no completó la autorización. Puedes intentarlo de nuevo.");
    void loadAccount();
    const timer = window.setInterval(() => void loadAccount(), 4000);
    return () => window.clearInterval(timer);
  }, [loadAccount]);

  async function unlinkAccount() {
    setUnlinking(true);
    setMessage("");
    try {
      const response = await fetch("/api/mc/unlink", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("No se pudo desvincular la cuenta.");
      const result = (await response.json()) as { revoked: boolean };
      setAccount(null);
      setMessage(result.revoked
        ? "Cuenta desvinculada, tokens revocados y datos eliminados."
        : "Cuenta desvinculada y datos eliminados. Kick no confirmó la revocación de los tokens.");
    } catch {
      setMessage("No se pudo desvincular. Vuelve a intentarlo.");
    } finally {
      setUnlinking(false);
    }
  }

  const validCode = /^[A-HJ-NP-Z2-9]{6}$/.test(code);
  const linked = Boolean(account?.active);

  return (
    <main className="relative min-h-screen overflow-hidden px-5 pb-12 pt-6 sm:px-8 sm:pt-8">
      <div className="pointer-events-none absolute -left-40 top-32 h-96 w-96 rounded-full bg-kick/[0.06] blur-[120px]" />
      <div className="pointer-events-none absolute -right-36 top-64 h-96 w-96 rounded-full bg-violet-500/[0.09] blur-[130px]" />

      <nav className="relative mx-auto flex max-w-6xl items-center justify-between">
        <a href="/" className="flex items-center gap-2.5" aria-label="KickLink inicio">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-kick text-ink shadow-glow">
            <Icon name="bolt" className="h-5 w-5 fill-current" />
          </span>
          <span className="text-[17px] font-bold tracking-tight">kick<span className="text-kick">link</span></span>
        </a>
        <span className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-400 sm:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-kick shadow-[0_0_8px_#53FC18]" />
          Minecraft × Kick
        </span>
      </nav>

      <section className="relative mx-auto mt-16 max-w-6xl sm:mt-24">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-kick/20 bg-kick/[0.06] px-3.5 py-1.5 text-xs font-medium text-kick">
            <Icon name="bolt" className="h-3.5 w-3.5" />
            Tu chat, directamente desde el juego
          </div>
          <h1 className="text-4xl font-semibold leading-[1.12] tracking-[-0.045em] sm:text-6xl">
            Conecta tu mundo
            <br />
            <span className="bg-gradient-to-r from-kick via-[#a3ff7e] to-violet-400 bg-clip-text text-transparent">con el chat de Kick.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-[15px] leading-7 text-zinc-400 sm:text-base">
            Vincula tu cuenta una vez y conversa con el streamer sin salir de Minecraft.
            Sin contraseñas compartidas. Tú tienes el control.
          </p>
        </div>

        <div className="mx-auto mt-12 grid max-w-5xl gap-5 lg:grid-cols-[1.08fr_.92fr]">
          <section className="panel relative overflow-hidden p-6 sm:p-8">
            <div className="absolute right-0 top-0 h-40 w-40 bg-kick/[0.06] blur-3xl" />
            <div className="relative">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.16em] text-zinc-500">Vinculación de cuenta</p>
                  <h2 className="mt-2 text-xl font-semibold tracking-tight">Tu conexión</h2>
                </div>
                <div className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${linked ? "border-kick/20 bg-kick/[0.07] text-kick" : "border-white/[0.08] bg-white/[0.03] text-zinc-400"}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${linked ? "bg-kick shadow-[0_0_7px_#53FC18]" : "bg-zinc-500"}`} />
                  {loading ? "Comprobando" : linked ? "Activa" : "Sin vincular"}
                </div>
              </div>

              {linked && account ? (
                <div className="mt-8">
                  <div className="flex items-center gap-4 rounded-2xl border border-kick/15 bg-kick/[0.04] p-4">
                    {account.profilePicture ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={account.profilePicture} alt="" className="h-14 w-14 rounded-full border border-white/10 object-cover" />
                    ) : (
                      <div className="grid h-14 w-14 place-items-center rounded-full bg-violet-500/15 text-lg font-semibold text-violet-300">
                        {account.kickUsername.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-zinc-500">Conectado como</p>
                      <p className="mt-1 truncate text-lg font-semibold">{account.kickUsername}</p>
                      <p className="mt-0.5 text-xs text-zinc-500">Minecraft: {account.mcUsername}</p>
                    </div>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-kick/10 text-kick">
                      <Icon name="check" className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-5 rounded-xl border border-white/[0.07] bg-black/20 px-4 py-3.5">
                    <p className="text-xs text-zinc-500">En el servidor, escribe</p>
                    <code className="mt-1.5 block font-mono text-sm text-kick">/kchat &lt;mensaje&gt;</code>
                  </div>
                  <button
                    onClick={() => void unlinkAccount()}
                    disabled={unlinking}
                    className="mt-5 inline-flex items-center gap-2 text-sm text-zinc-500 transition hover:text-red-300 disabled:opacity-50"
                  >
                    {unlinking ? <Icon name="loader" className="h-4 w-4" /> : <Icon name="unlink" className="h-4 w-4" />}
                    Desvincular cuenta
                  </button>
                </div>
              ) : (
                <div className="mt-8">
                  <div className="rounded-2xl border border-white/[0.07] bg-black/20 p-5">
                    <div className="flex items-center gap-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-500/10 text-violet-300">
                        <Icon name="link" />
                      </span>
                      <div>
                        <p className="text-sm font-medium">Código de vinculación</p>
                        <p className="mt-0.5 text-xs text-zinc-500">Generado por el servidor de Minecraft</p>
                      </div>
                    </div>
                    {validCode ? (
                      <div className="mt-5 flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3">
                        <span className="font-mono text-2xl font-semibold tracking-[0.28em] text-white">{code}</span>
                        <span className="rounded-md bg-kick/[0.08] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-kick">Detectado</span>
                      </div>
                    ) : (
                      <div className="mt-5 rounded-xl border border-dashed border-white/[0.12] px-4 py-4 text-sm leading-6 text-zinc-500">
                        Abre el enlace que te envió el servidor para detectar tu código y comenzar.
                      </div>
                    )}
                  </div>
                  <a
                    href={validCode ? `/api/auth/kick/login?code=${encodeURIComponent(code)}` : undefined}
                    aria-disabled={!validCode}
                    className={`mt-4 flex w-full items-center justify-center gap-2.5 rounded-xl px-5 py-3.5 text-sm font-semibold transition ${validCode ? "bg-kick text-ink shadow-glow hover:bg-[#70ff42]" : "cursor-not-allowed bg-white/[0.06] text-zinc-600"}`}
                  >
                    <Icon name="bolt" className="h-4 w-4 fill-current" />
                    Autorizar con Kick
                    <Icon name="arrow" className="ml-auto h-4 w-4" />
                  </a>
                  <p className="mt-3 text-center text-xs text-zinc-600">El código caduca en 10 minutos y solo se puede usar una vez.</p>
                </div>
              )}
              {message && <p role="status" className="mt-4 text-sm text-zinc-400">{message}</p>}
            </div>
          </section>

          <section className="panel flex flex-col p-6 sm:p-8">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-zinc-500">Así de sencillo</p>
              <h2 className="mt-2 text-xl font-semibold tracking-tight">Listo en tres pasos</h2>
            </div>
            <div className="mt-7 space-y-6">
              {[
                ["01", "Abre el enlace", "Usa el enlace de vinculación que aparece en el chat del juego."],
                ["02", "Autoriza con Kick", "Inicia sesión en Kick y acepta los permisos solicitados."],
                ["03", "Escribe desde Minecraft", "Usa /kchat <mensaje> y tu mensaje llegará al streamer."],
              ].map(([number, title, description]) => (
                <div key={number} className="flex gap-4">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border text-xs font-semibold ${number === "02" ? "border-violet-400/20 bg-violet-400/[0.08] text-violet-300" : "border-white/[0.08] bg-white/[0.03] text-zinc-400"}`}>{number}</span>
                  <div className="pt-0.5">
                    <p className="text-sm font-medium">{title}</p>
                    <p className="mt-1 text-[13px] leading-5 text-zinc-500">{description}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-auto pt-8">
              <div className="flex gap-3 rounded-xl border border-violet-400/15 bg-violet-400/[0.045] p-4">
                <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
                <p className="text-xs leading-5 text-zinc-400">
                  Tu contraseña nunca se comparte con este sitio. Puedes revocar el acceso o desvincular tu cuenta cuando quieras.
                </p>
              </div>
            </div>
          </section>
        </div>
      </section>

      <footer className="relative mx-auto mt-12 flex max-w-6xl flex-col items-center justify-between gap-3 border-t border-white/[0.06] pt-5 text-xs text-zinc-600 sm:flex-row">
        <span>KickLink <span className="text-zinc-700">·</span> Hecho para jugar y conversar</span>
        <span className="flex items-center gap-1.5"><Icon name="shield" className="h-3.5 w-3.5" /> Conexión segura con OAuth</span>
      </footer>
    </main>
  );
}
