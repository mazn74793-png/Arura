import { useState } from 'react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { LogIn, ChevronLeft, Loader2, AlertCircle } from 'lucide-react';

export default function AuthPage() {
  const { loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      console.error('Google login error:', err);
      if (err?.code === 'auth/popup-closed-by-user') {
        setError('Sign-in was cancelled. Please try again.');
      } else if (err?.code === 'auth/popup-blocked') {
        setError('Pop-up was blocked by your browser. Please allow pop-ups and try again.');
      } else {
        setError('Failed to sign in with Google. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 selection:bg-white selection:text-black">
      <button
        onClick={() => navigate('/')}
        className="absolute top-8 left-8 flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-neutral-500 hover:text-white transition-colors"
      >
        <ChevronLeft className="w-4 h-4" /> Back to Home
      </button>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full space-y-12 text-center"
      >
        <div className="space-y-4">
          <h1 className="text-4xl md:text-6xl font-display tracking-tighter uppercase">Join Aurora</h1>
          <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-[0.3em] leading-relaxed">
            Sync your saved wishlist and track your orders across devices.
          </p>
        </div>

        <div className="bg-neutral-900/50 border border-white/5 p-8 md:p-12 space-y-6 backdrop-blur-xl">
          <button
            type="button"
            onClick={handleLogin}
            disabled={signingIn}
            className="w-full flex items-center justify-center gap-4 py-5 bg-white text-black text-[10px] font-mono font-bold uppercase tracking-[0.2em] hover:bg-neutral-200 transition-colors disabled:opacity-50"
          >
            {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          {error && (
            <div className="flex items-center gap-2 justify-center text-[10px] font-mono text-red-400 bg-red-500/10 border border-red-500/20 px-4 py-3">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <p className="text-[8px] font-mono text-neutral-600 uppercase tracking-widest leading-loose">
            By continuing, you agree to our terms of use and privacy policy.
          </p>
        </div>

        <div className="pt-8">
          <div className="text-[10px] font-mono text-neutral-800 uppercase tracking-[0.5em]">Aurora Brand</div>
        </div>
      </motion.div>
    </div>
  );
}
