import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import { GoogleButton } from '../componentes/GoogleButton';
import { LoginIllustration } from '../componentes/LoginIllustration';
import { PasswordHelp } from '../componentes/PasswordHelp';
import { useSession } from '../contexto/SessionContext';
import { readRememberedUser, rememberUser } from '../utilidades/remembered-user';
import './login-page.scss';

const ACCESS_REQUEST = 'Hola, necesito acceso a la web Distribución de rutas. ¿Me pueden ayudar?';

export function LoginPage() {
  const { notice, options, signIn, signInWithGoogle } = useSession();
  const [username, setUsername] = useState(readRememberedUser);
  const [remember, setRemember] = useState(username !== '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [sending, setSending] = useState(false);
  // Cada intento tiene su número: el mismo error repetido vuelve a sacudirse
  const [failure, setFailure] = useState<{ text: string; attempt: number } | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const previous = document.title;
    document.title = 'Iniciar sesión | Distribución de rutas';
    return () => { document.title = previous; };
  }, []);

  const enter = useCallback(async (attempt: () => Promise<void>): Promise<boolean> => {
    setSending(true);
    try {
      await attempt();
      return true;
    } catch (reason) {
      setFailure((current) => ({ text: (reason as Error).message, attempt: (current?.attempt ?? 0) + 1 }));
      setSending(false);
      return false;
    }
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const entered = await enter(async () => {
      await signIn(username, password);
      rememberUser(remember ? username.trim() : null);
    });
    if (!entered) passwordRef.current?.select();
  }
  const enterWithGoogle = useCallback((idToken: string) => {
    void enter(() => signInWithGoogle(idToken));
  }, [enter, signInWithGoogle]);

  const message = failure?.text ?? notice;
  return (
    <main className="login-page">
      <section className="login-side">
        <div className="login-brand">
          <img src="/logo_gp_icono.png" alt="" width={48} height={48} />
          <span>Grupo<strong>Pecuario</strong></span>
        </div>

        <div className="login-side__content">
          <p className="login-side__eyebrow">Plataforma de distribución</p>
          <h1>Iniciar sesión</h1>
          <p className="login-side__intro">Accede a tu espacio de trabajo.</p>

          {message && (
            <p key={failure?.attempt ?? 'aviso'} className={`login-message ${failure ? 'is-error' : ''}`} role="alert">
              <i className={`pi ${failure ? 'pi-exclamation-circle' : 'pi-info-circle'}`} aria-hidden="true" /> {message}
            </p>
          )}

          <form onSubmit={submit}>
            <label htmlFor="usuario">Usuario</label>
            <div className="login-field">
              <input id="usuario" name="username" value={username} onChange={(event) => setUsername(event.target.value)}
                autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                enterKeyHint="next" maxLength={50} required />
            </div>

            <label htmlFor="current-password">Contraseña</label>
            <div className="login-field login-field--password">
              <input ref={passwordRef} id="current-password" name="password" type={showPassword ? 'text' : 'password'}
                value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password"
                autoCapitalize="none" spellCheck={false} enterKeyHint="done" maxLength={50} required />
              <button type="button" className="login-field__toggle" onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}>
                <i className={`pi ${showPassword ? 'pi-eye-slash' : 'pi-eye'}`} aria-hidden="true" />
              </button>
            </div>

            <div className="login-options">
              <label>
                <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                Recordarme
              </label>
              <button type="button" className="login-link" aria-haspopup="dialog" onClick={() => setHelpOpen(true)}>
                ¿Olvidaste tu contraseña?
              </button>
            </div>

            <button type="submit" className="login-submit" disabled={sending}>
              {sending ? <><i className="pi pi-spin pi-spinner" aria-hidden="true" /> Ingresando…</> : 'Ingresar'}
            </button>
          </form>

          {options.googleClientId && <GoogleButton clientId={options.googleClientId} onToken={enterWithGoogle} />}

          <p className="login-request">Por seguridad se registra tu ingreso y, si lo permites en el navegador, desde dónde entras.</p>

          {options.supportWhatsapp && (
            <p className="login-request">
              ¿No tienes acceso?{' '}
              <a className="login-link" target="_blank" rel="noreferrer"
                href={`https://wa.me/${options.supportWhatsapp}?text=${encodeURIComponent(ACCESS_REQUEST)}`}>
                Pídelo a Sistemas
              </a>
            </p>
          )}
        </div>
      </section>

      <section className="login-art"><LoginIllustration /></section>
      {helpOpen && (
        <PasswordHelp username={username} whatsapp={options.supportWhatsapp} onClose={() => setHelpOpen(false)} />
      )}
    </main>
  );
}
