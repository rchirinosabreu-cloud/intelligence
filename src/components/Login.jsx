import React, { useEffect, useRef, useState } from 'react';
import { AgencyLogo, agencyBrandAttributes } from '@/components/agency/AgencyBrand';
import { useAgency } from '@/context/AgencyContext';
import { LEGAL_ENTITY } from '@/components/public/legalEntity';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, KeyRound, Lock, Mail } from '@/components/ui/icons';
import OtpCodeInput from '@/components/ui/OtpCodeInput';
import ProductOverview from '@/components/public/ProductOverview';
import { getApiBaseUrl } from '../lib/apiBaseUrl';
import {
  forgetTrustedDevice,
  normalizeSecondFactorInput,
  rememberTrustedDevice,
  trustedDeviceFor
} from '../lib/mfaClient';

const deviceStorage = () => (typeof window === 'undefined' ? null : window.localStorage);

const Login = ({ onLogin }) => {
  const agency = useAgency();
  const showProductOverview = agency.originalBrand && !agency.partial;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const mfaInputRef = useRef(null);
  const verifyingRef = useRef(false);
  const location = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('expired') === 'true') {
      setInfoMsg('Tu sesión ha expirado por seguridad. Ingresa nuevamente.');
    }
    if (params.get('passwordChanged') === 'true') {
      setInfoMsg('Contraseña actualizada. Ingresa nuevamente con tu nueva clave.');
    }
  }, [location]);

  const clearMessages = () => {
    setErrorMsg('');
    setInfoMsg('');
  };

  const switchToLogin = () => {
    setAuthMode('login');
    setChallengeToken('');
    setMfaCode('');
    setUseBackupCode(false);
    setResetCode('');
    setNewPassword('');
    setConfirmPassword('');
    clearMessages();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setErrorMsg('');

    try {
      // Desde un dispositivo recordado en los últimos 7 días la contraseña basta.
      const trustedDevice = trustedDeviceFor(deviceStorage(), email);
      const response = await fetch(`${getApiBaseUrl()}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, ...(trustedDevice ? { trustedDevice: trustedDevice } : {}) })
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Credenciales incorrectas');
      }

      // Con verificación en dos pasos, la contraseña solo trae el pase para pedir el código.
      if (data.mfaRequired && data.challengeToken) {
        // Si se mandó un pase y aun así pide el código, ese pase ya no vale: se olvida.
        if (trustedDevice) forgetTrustedDevice(deviceStorage(), email);
        setChallengeToken(data.challengeToken);
        setMfaCode('');
        setUseBackupCode(false);
        setAuthMode('mfa');
        return;
      }

      if (data.token) {
        onLogin(data.token, data.user);
      }
    } catch (error) {
      console.error('Login error:', error);
      setErrorMsg(error.message);
    } finally {
      setLoading(false);
    }
  };

  // Lo llaman el botón y la sexta casilla; el candado evita mandar el mismo código dos veces.
  const verifyMfa = async (code) => {
    if (verifyingRef.current || !code) return;
    verifyingRef.current = true;
    setLoading(true);
    setErrorMsg('');

    try {
      const response = await fetch(`${getApiBaseUrl()}/api/login/mfa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeToken, code, rememberDevice })
      });
      const data = await response.json().catch(() => ({}));

      if (response.status === 401 && data.code === 'MFA_CHALLENGE_INVALID') {
        setChallengeToken('');
        setPassword('');
        setAuthMode('login');
        throw new Error(data.message);
      }
      if (!response.ok) {
        setMfaCode('');
        mfaInputRef.current?.focus();
        throw new Error(data.message || 'El código no es válido.');
      }

      if (data.token) {
        if (data.trustedDeviceToken) rememberTrustedDevice(deviceStorage(), email, data.trustedDeviceToken);
        else forgetTrustedDevice(deviceStorage(), email);
        onLogin(data.token, { ...data.user, recoveryCodesRemaining: data.recoveryCodesRemaining });
      }
    } catch (error) {
      console.error('MFA login error:', error);
      setErrorMsg(error.message);
    } finally {
      verifyingRef.current = false;
      setLoading(false);
    }
  };

  const handleMfaSubmit = (event) => {
    event.preventDefault();
    verifyMfa(mfaCode);
  };

  const toggleBackupCode = () => {
    setUseBackupCode((previous) => !previous);
    setMfaCode('');
    setErrorMsg('');
  };

  const handleResetRequest = async (event) => {
    event.preventDefault();
    setLoading(true);
    clearMessages();

    try {
      const response = await fetch(`${getApiBaseUrl()}/api/password-reset/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'No pudimos enviar el código de recuperación.');
      }

      setInfoMsg(data.message || 'Si el correo existe, enviaremos un código de recuperación.');
      setAuthMode('reset-confirm');
    } catch (error) {
      console.error('Password reset request error:', error);
      setErrorMsg(error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetConfirm = async (event) => {
    event.preventDefault();
    clearMessages();

    if (newPassword !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${getApiBaseUrl()}/api/password-reset/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: resetCode, newPassword })
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'No pudimos actualizar la contraseña.');
      }

      setPassword('');
      setResetCode('');
      setNewPassword('');
      setConfirmPassword('');
      setAuthMode('login');
      setInfoMsg(data.message || 'Contraseña actualizada. Ingresa nuevamente con tu nueva clave.');
    } catch (error) {
      console.error('Password reset confirm error:', error);
      setErrorMsg(error.message);
    } finally {
      setLoading(false);
    }
  };

  const isResetRequest = authMode === 'reset-request';
  const isResetConfirm = authMode === 'reset-confirm';
  const isMfa = authMode === 'mfa';

  return (
    <div className="min-h-screen bg-white text-zinc-950 dark:bg-zinc-950 dark:text-white">
      <div data-agency-auth {...agencyBrandAttributes(agency)} className="grid min-h-screen lg:grid-cols-[0.95fr_1.05fr]">
        <section aria-label="Espacio de trabajo" className="relative hidden min-w-0 overflow-hidden bg-zinc-950 lg:block">
          {agency.originalBrand ? <img
            src="/brainstudio-login-hero.png"
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          /> : (
            <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_28%_24%,#fbf5ef_5%,#e9e1ea_48%,#b9afd4_90%)]">
              <div className="absolute left-[6%] top-[24%] h-[29%] w-[87%] -rotate-45 rounded-[50%] border border-violet-400/50">
                <span className="absolute bottom-[14%] left-[14%] size-4 rounded-full bg-violet-400 shadow-inner" />
                <span className="absolute right-[16%] top-[12%] size-3 rounded-full bg-teal-300 shadow-inner" />
              </div>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/25 to-zinc-950/5" />
          <div className="absolute inset-x-0 bottom-0 p-12">
            <div className="mb-10 inline-flex items-center gap-3 rounded-full border border-white/10 bg-white/10 px-4 py-2 text-xs font-semibold text-white/90 backdrop-blur-xl">
              <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_18px_rgba(103,232,249,0.85)]" />
              {agency.originalBrand ? 'Brainstudio OS' : 'Acceso del equipo'}
            </div>
            <h2 className="max-w-md break-words text-4xl font-bold leading-tight text-white [overflow-wrap:anywhere]">
              {agency.originalBrand ? 'Imagina. Crea. Conecta. Trasciende.' : `Espacio de ${agency.name}`}
            </h2>
            <p className="mt-5 max-w-md text-sm leading-6 text-white/70">
              {agency.originalBrand
                ? 'La operación creativa de Brainstudio reunida en un solo lugar para convertir ideas en movimiento.'
                : 'Tu cuenta personal te da acceso a las herramientas que la agencia ha habilitado para ti.'}
            </p>
          </div>
        </section>

        <main className="flex min-h-screen min-w-0 items-center justify-center px-6 py-10">
          <div className="w-full max-w-md">
            <div className="mb-10">
              <AgencyLogo agency={agency} className="mb-7 h-16 w-auto max-w-full object-contain object-left" fallback={agency.originalBrand
                ? <img src="/brainstudio-logo.png" alt={agency.name} className="mb-7 h-16 w-auto object-contain" />
                : <span aria-hidden="true" className="mb-7 grid size-16 place-items-center rounded-2xl bg-zinc-100 text-3xl font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">{Array.from(agency.name)[0]}</span>
              } />
              <p className={`break-words text-sm font-semibold [overflow-wrap:anywhere] ${agency.branding ? "text-foreground" : "text-indigo-600 dark:text-indigo-300"}`}>{agency.originalBrand ? LEGAL_ENTITY.platform : agency.name}</p>
              <h1 className="mt-3 text-4xl font-bold tracking-tight text-zinc-950 dark:text-white">
                {authMode === 'login' ? 'Bienvenido de nuevo' : isMfa ? 'Verificación en dos pasos' : 'Recupera tu acceso'}
              </h1>
              <p className="mt-3 text-sm leading-6 text-zinc-500 dark:text-zinc-400">
                {authMode === 'login'
                  ? 'Accede a la plataforma operativa de la agencia.'
                  : isMfa
                    ? useBackupCode
                      ? 'Escribe uno de tus códigos de respaldo. Cada uno sirve una sola vez.'
                      : 'Escribe el código de seis dígitos de tu app autenticadora.'
                    : 'Te enviaremos un código al correo registrado para crear una nueva contraseña.'}
              </p>
            </div>

            <form
              onSubmit={isMfa ? handleMfaSubmit : isResetRequest ? handleResetRequest : isResetConfirm ? handleResetConfirm : handleSubmit}
              className="space-y-5"
            >
              {errorMsg && (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-center text-sm text-red-600 animate-in fade-in zoom-in duration-300 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-center text-sm text-indigo-700 animate-in fade-in zoom-in duration-300 dark:border-indigo-500/20 dark:bg-indigo-500/10 dark:text-indigo-200">
                  {infoMsg}
                </div>
              )}

              {isMfa && !useBackupCode && (
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-zinc-600 dark:text-zinc-300">Código de verificación</span>
                  <OtpCodeInput
                    ref={mfaInputRef}
                    value={mfaCode}
                    onChange={setMfaCode}
                    onComplete={verifyMfa}
                    busy={loading}
                    invalid={Boolean(errorMsg) && !mfaCode}
                    autoFocus
                  />
                </label>
              )}

              {isMfa && useBackupCode && (
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-zinc-600 dark:text-zinc-300">Código de respaldo</span>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-cyan-deep dark:text-brand-cyan" />
                    <input
                      type="text"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      autoFocus
                      value={mfaCode}
                      onChange={(event) => setMfaCode(normalizeSecondFactorInput(event.target.value))}
                      className="w-full rounded-2xl border border-zinc-200 bg-white py-3 pl-11 pr-4 font-mono tracking-widest text-zinc-950 outline-none transition placeholder:text-zinc-400 focus:border-brand-cyan focus:ring-4 focus:ring-brand-cyan/20 dark:border-white/10 dark:bg-white/5 dark:text-white"
                      placeholder="abcde-fghjk"
                      required
                    />
                  </div>
                </label>
              )}

              {isMfa && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={rememberDevice}
                      onChange={(event) => setRememberDevice(event.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300 accent-[rgb(var(--brand-cyan))] dark:border-zinc-600"
                    />
                    Recordar este dispositivo por 7 días
                  </label>
                  <button
                    type="button"
                    onClick={toggleBackupCode}
                    className="agency-brand-link min-h-11 text-xs font-semibold text-brand-cyan-deep transition-colors hover:text-brand-cyan dark:text-brand-cyan"
                  >
                    {useBackupCode ? 'Usar el código de la app' : 'Usar un código de respaldo'}
                  </button>
                </div>
              )}

              {!isMfa && (
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-zinc-600 dark:text-zinc-300">Correo electrónico</span>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="w-full rounded-2xl border border-zinc-200 bg-white py-3 pl-11 pr-4 text-zinc-950 outline-none transition placeholder:text-zinc-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100 dark:border-white/10 dark:bg-white/5 dark:text-white dark:focus:ring-indigo-500/20"
                    placeholder="tu@email.com"
                    required
                  />
                </div>
              </label>
              )}

              {authMode === 'login' && (
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-zinc-600 dark:text-zinc-300">Contraseña</span>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                    <input
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="w-full rounded-2xl border border-zinc-200 bg-white py-3 pl-11 pr-4 text-zinc-950 outline-none transition placeholder:text-zinc-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100 dark:border-white/10 dark:bg-white/5 dark:text-white dark:focus:ring-indigo-500/20"
                      placeholder="********"
                      required
                    />
                  </div>
                </label>
              )}

              {isResetConfirm && (
                <>
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-zinc-600 dark:text-zinc-300">Código de verificación</span>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={resetCode}
                        onChange={(event) => setResetCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                        className="w-full rounded-2xl border border-zinc-200 bg-white py-3 pl-11 pr-4 text-zinc-950 outline-none transition placeholder:text-zinc-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100 dark:border-white/10 dark:bg-white/5 dark:text-white dark:focus:ring-indigo-500/20"
                        placeholder="000000"
                        required
                      />
                    </div>
                  </label>

                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-zinc-600 dark:text-zinc-300">Nueva contraseña</span>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(event) => setNewPassword(event.target.value)}
                        className="w-full rounded-2xl border border-zinc-200 bg-white py-3 pl-11 pr-4 text-zinc-950 outline-none transition placeholder:text-zinc-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100 dark:border-white/10 dark:bg-white/5 dark:text-white dark:focus:ring-indigo-500/20"
                        placeholder="Minimo 8 caracteres"
                        required
                      />
                    </div>
                  </label>

                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-zinc-600 dark:text-zinc-300">Confirmar contraseña</span>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        className="w-full rounded-2xl border border-zinc-200 bg-white py-3 pl-11 pr-4 text-zinc-950 outline-none transition placeholder:text-zinc-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100 dark:border-white/10 dark:bg-white/5 dark:text-white dark:focus:ring-indigo-500/20"
                        placeholder="Repite la nueva contraseña"
                        required
                      />
                    </div>
                  </label>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="agency-brand-action mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#009EB9] px-4 py-3 font-semibold text-white shadow-lg shadow-[#009EB9]/20 transition hover:bg-[#008CA4] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading
                  ? 'Verificando...'
                  : isMfa
                    ? 'Verificar y entrar'
                    : isResetRequest
                    ? 'Enviar código'
                    : isResetConfirm
                      ? 'Actualizar contraseña'
                      : 'Acceder'}
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              {authMode === 'login' ? (
                <button
                  type="button"
                  onClick={() => {
                    clearMessages();
                    setAuthMode('reset-request');
                  }}
                  className="agency-brand-link text-xs font-semibold text-indigo-600 transition-colors hover:text-indigo-700 dark:text-indigo-300 dark:hover:text-indigo-200"
                >
                  Olvidé mi contraseña
                </button>
              ) : (
                <button
                  type="button"
                  onClick={switchToLogin}
                  className="agency-brand-link inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 transition-colors hover:text-indigo-700 dark:text-indigo-300 dark:hover:text-indigo-200"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Volver al login
                </button>
              )}
            </div>

            {agency.originalBrand && <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
              <Link
                to="/ayuda"
                className="text-xs font-medium text-zinc-400 transition-colors hover:text-brand-green-deep dark:hover:text-brand-green"
              >
                Ayuda
              </Link>
              <Link
                to="/seguridad"
                className="text-xs font-medium text-zinc-400 transition-colors hover:text-brand-cyan-deep dark:hover:text-brand-cyan"
              >
                Seguridad e IA
              </Link>
              <Link
                to="/privacidad"
                className="text-xs font-medium text-zinc-400 transition-colors hover:text-indigo-600 dark:hover:text-indigo-300"
              >
                Privacidad
              </Link>
              <Link
                to="/terminos"
                className="text-xs font-medium text-zinc-400 transition-colors hover:text-indigo-600 dark:hover:text-indigo-300"
              >
                Términos
              </Link>
            </div>}

            {showProductOverview && <a
              href="#producto"
              className="mt-8 inline-flex min-h-11 items-center text-xs font-semibold text-brand-cyan-deep transition-colors hover:text-brand-cyan dark:text-brand-cyan"
            >
              ¿Qué es Brainstudio Intelligence?
            </a>}
          </div>
        </main>
      </div>
      {showProductOverview && <ProductOverview />}
    </div>
  );
};

export default Login;
