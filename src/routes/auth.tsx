import { useEffect, useState } from "react";
import { ArrowRight, BarChart3, Eye, EyeOff, LockKeyhole, MapPinned, Package, UserRound } from "lucide-react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { loginStatus, usernameLogin } from "@/lib/username-login.functions";
import { INVALID_CREDENTIALS, loginCredentialsSchema, setupCredentialsSchema } from "@/lib/login-credentials";
import warehouse from "@/assets/welcome-warehouse.jpg.asset.json";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar | NESPECTION" },
      { name: "description", content: "Acesso ao sistema NESPECTION." },
      { property: "og:title", content: "Entrar | NESPECTION" },
      { property: "og:description", content: "Acesso à plataforma NESPECTION." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type AuthMode = "login" | "setup";

function AuthPage() {
  const navigate = useNavigate();
  const login = useServerFn(usernameLogin);
  const getStatus = useServerFn(loginStatus);
  const [mode, setMode] = useState<AuthMode>("login");
  const [setupAvailable, setSetupAvailable] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let active = true;
    void getStatus().then((data) => {
      if (!active) return;
      const available = data.setupAvailable === true;
      setSetupAvailable(available);
      if (available) setMode("setup");
    }).catch(() => { /* Fail closed on an unavailable administrator count. */ });
    return () => { active = false; };
  }, [getStatus]);

  const isSetup = mode === "setup" && setupAvailable;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (isSetup && password !== confirmPassword) {
      toast.error("As palavras-passe não coincidem.");
      return;
    }
    const schema = isSetup ? setupCredentialsSchema : loginCredentialsSchema;
    if (!schema.safeParse({ username, password }).success) {
      toast.error(INVALID_CREDENTIALS);
      return;
    }
    setBusy(true);
    try {
      const result = await login({ data: { action: isSetup ? "bootstrap" : "login", username, password } });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      const { error } = await supabase.auth.setSession(result.session);
      if (error) {
        toast.error(INVALID_CREDENTIALS);
        return;
      }
      setPassword("");
      setConfirmPassword("");
      await navigate({ to: "/" });
    } catch {
      toast.error(INVALID_CREDENTIALS);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-dvh items-stretch justify-center overflow-x-clip bg-[#003d2b] p-0">
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-[48%] h-72 w-72 rounded-full bg-[#bcebd7]/50 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-28 h-96 w-96 rounded-full bg-[#c7f2df]/70 blur-3xl" />
      <div className="relative grid min-h-dvh w-full grid-cols-1 overflow-hidden bg-[#003d2b] md:grid-cols-[1.05fr_0.95fr]">
        <section className="flex min-h-0 flex-col items-center justify-center bg-gradient-to-br from-[#003d2b] via-[#003626] to-[#002d22] px-5 py-8 text-center text-white sm:px-8 lg:px-12">
          <div className="mb-5 flex shrink-0 items-center justify-center gap-3 sm:mb-7">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#28e47b] to-[#00a85a] shadow-lg shadow-emerald-950/30 sm:h-12 sm:w-12">
              <Package className="h-7 w-7 text-[#003d2b]" strokeWidth={2.4} />
            </div>
            <div className="h-10 w-px bg-white/25" />
            <span className="text-[22px] font-extrabold leading-[1.05] tracking-wide sm:text-[25px]">NESPECTION</span>
          </div>
          <div className="mb-5 shrink-0 sm:mb-6">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{isSetup ? "Configurar acesso" : "Acesso ao sistema"}</h1>
            <p className="mx-auto mt-2 max-w-sm text-sm text-emerald-50/75 sm:text-base">
              {isSetup ? "Crie a primeira conta de administrador para começar." : "Entre com o seu utilizador e palavra-passe."}
            </p>
          </div>
          <form onSubmit={submit} className="mx-auto w-full max-w-[390px] shrink-0 space-y-3">
            <label className="flex h-12 items-center gap-3 rounded-xl border border-emerald-200/35 bg-white/[0.045] px-4 transition focus-within:border-emerald-300 focus-within:bg-white/[0.08] sm:h-[54px]">
              <UserRound className="h-5 w-5 shrink-0 text-emerald-100/75" />
              <Input type="text" placeholder="Nome de utilizador" aria-label="Nome de utilizador" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,39}" title="Use letras, números, ponto, hífen ou underscore." className="h-full border-0 bg-transparent px-0 text-sm text-white shadow-none placeholder:text-emerald-50/65 focus-visible:ring-0" />
            </label>
            <label className="flex h-12 items-center gap-3 rounded-xl border border-emerald-200/35 bg-white/[0.045] px-4 transition focus-within:border-emerald-300 focus-within:bg-white/[0.08] sm:h-[54px]">
              <LockKeyhole className="h-5 w-5 shrink-0 text-emerald-100/75" />
              <Input type={showPassword ? "text" : "password"} placeholder="Palavra-passe" aria-label="Palavra-passe" autoComplete={isSetup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={isSetup ? 8 : undefined} className="h-full border-0 bg-transparent px-0 text-sm text-white shadow-none placeholder:text-emerald-50/65 focus-visible:ring-0" />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar palavra-passe" : "Mostrar palavra-passe"} className="shrink-0 text-emerald-50/80 transition hover:text-white">
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </label>
            {isSetup && <Input type="password" placeholder="Confirmar palavra-passe" aria-label="Confirmar palavra-passe" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} className="h-12 rounded-xl border-emerald-200/35 bg-white/[0.045] px-4 text-sm text-white placeholder:text-emerald-50/65 sm:h-[54px]" />}
            <Button type="submit" disabled={busy} className="h-12 w-full rounded-xl bg-gradient-to-r from-[#20cf70] to-[#00a957] text-base font-bold text-white shadow-lg shadow-emerald-950/25 transition hover:brightness-110 sm:h-[54px]">
              {busy ? (isSetup ? "A criar administrador…" : "A entrar…") : (isSetup ? "Criar administrador e entrar" : "Entrar")}
              {!busy && <ArrowRight className="ml-2 h-5 w-5" />}
            </Button>
            {setupAvailable && <Button type="button" variant="ghost" className="h-9 w-full text-sm text-emerald-100 hover:bg-white/10 hover:text-white" onClick={() => setMode(isSetup ? "login" : "setup")}>{isSetup ? "Já tenho uma conta" : "Criar primeiro administrador"}</Button>}
          </form>
        </section>
        <aside className="relative hidden min-h-0 overflow-hidden md:flex md:flex-col md:justify-center md:px-8 lg:px-12">
          <img src={warehouse.url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover object-center" />
          <div className="absolute inset-0 bg-gradient-to-br from-[#002d21]/95 via-[#003d2b]/80 to-[#001f18]/65" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_85%,rgba(0,214,111,0.24),transparent_38%)]" />
          <div className="relative z-10 mx-auto w-full max-w-md">
            <h2 className="text-2xl font-bold leading-tight tracking-tight text-white lg:text-3xl xl:text-[36px]">Gestão de<span className="block text-[#39e783]">Encomendas e Rotas</span></h2>
            <div className="mt-7 space-y-4 lg:mt-8">
              {[
                { icon: Package, label: "Controlo de encomendas" },
                { icon: MapPinned, label: "Planeamento de rotas" },
                { icon: BarChart3, label: "Histórico e relatórios" },
              ].map(({ icon: Icon, label }) => (
                <div key={label} className="flex items-center gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#5be99b]/70 bg-emerald-950/35 text-[#75f0ad] shadow-[0_0_22px_rgba(26,211,116,0.12)] lg:h-12 lg:w-12"><Icon className="h-6 w-6 lg:h-7 lg:w-7" strokeWidth={1.8} /></div>
                  <span className="text-sm font-medium text-white lg:text-base">{label}</span>
                </div>
              ))}
            </div>
          </div>
          <div aria-hidden="true" className="absolute -bottom-24 -right-10 h-72 w-72 rotate-[30deg] rounded-[36px] border-[18px] border-[#2ee883]/55 bg-[#0f6b42]/40" />
        </aside>
      </div>
    </main>
  );
}
