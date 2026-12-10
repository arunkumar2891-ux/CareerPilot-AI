import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Mail, Chrome, Sparkles, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LogoLockup } from '@/components/brand/LogoLockup';
import { FadeIn, InlineLoader, ScanLineBackground } from '@/components/motion';
import { useAuthStore } from '@/store';
import { classifyOAuthReturn } from '@/utils/auth-return';
import { toast } from 'sonner';

export function AuthPage() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const { user, initializing, signIn, signUp, signInWithOAuth, signInWithMagicLink, loading } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const decision = classifyOAuthReturn(location.pathname, location.search, location.hash);
    if (decision.kind !== 'auth-error') return;
    setAuthError(decision.message);
    if (location.search || location.hash) navigate('/auth', { replace: true });
  }, [location.pathname, location.search, location.hash, navigate]);

  useEffect(() => {
    if (!initializing && user) navigate('/', { replace: true });
  }, [initializing, user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) { toast.error('Please enter your email and password'); return; }
    if (mode === 'signup' && !fullName) { toast.error('Please enter your name'); return; }
    const result = mode === 'signin' ? await signIn(email, password) : await signUp(email, password, fullName);
    if (result.error) toast.error(result.error);
    else { toast.success(mode === 'signin' ? 'Welcome back!' : 'Account created!'); navigate('/'); }
  };

  const handleOAuth = async () => {
    try { await signInWithOAuth('google'); }
    catch (err) { setAuthError(err instanceof Error ? err.message : 'Google sign-in failed'); }
  };

  const handleMagicLink = async () => {
    if (!email) { toast.error('Enter your email first'); return; }
    const result = await signInWithMagicLink(email);
    if (result.error) toast.error(result.error); else toast.success('Magic link sent to your email');
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background">
      <ScanLineBackground />

      <FadeIn className="relative z-10 w-full max-w-md px-4">
        <div className="glass-card p-6 sm:p-8">
          <div className="mb-8 flex flex-col items-center text-center">
            <h1 className="flex flex-col items-center">
              <LogoLockup size="lg" animated />
              <span className="sr-only">CareerPilot AI</span>
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">Your autonomous AI job search copilot</p>
          </div>

          {authError ? (
            <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive break-words">
              {authError}
            </p>
          ) : null}

          <div className="mb-6 flex rounded-lg bg-muted p-1">
            <button onClick={() => setMode('signin')} className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ${mode === 'signin' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>Sign In</button>
            <button onClick={() => setMode('signup')} className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ${mode === 'signup' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>Sign Up</button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-2"><Label htmlFor="fullName">Full Name</Label><Input id="fullName" type="text" placeholder="Alex Morgan" value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
            )}
            <div className="space-y-2"><Label htmlFor="email">Email</Label><Input id="email" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="password">Password</Label><Input id="password" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            <Button type="submit" disabled={loading} className="w-full gap-2">
              {loading ? <InlineLoader /> : <ArrowRight className="h-4 w-4" />}
              {mode === 'signin' ? 'Sign In' : 'Create Account'}
            </Button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" /><span className="text-xs text-muted-foreground">or continue with</span><div className="h-px flex-1 bg-border" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={handleOAuth} className="flex-col gap-1 py-3"><Chrome className="h-5 w-5" /><span className="text-2xs">Google</span></Button>
            <Button variant="outline" onClick={handleMagicLink} className="flex-col gap-1 py-3"><Mail className="h-5 w-5" /><span className="text-2xs">Magic</span></Button>
          </div>

          <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Sparkles className="h-3 w-3 text-primary" /><span>Connected to Supabase — sign up to get started</span>
          </div>
        </div>
      </FadeIn>
    </div>
  );
}
