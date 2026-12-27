
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Eye,
  EyeOff,
  UtensilsCrossed,
  Mail,
  LockKeyhole,
  Sparkles,
  Loader2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      await login({ email, password });
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to log in. Try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#090d18] px-5 py-10 text-white">
      <div className="w-full max-w-md">
        <div className="mb-9 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500">
            <UtensilsCrossed size={27} />
          </div>

          <h1 className="text-3xl font-bold tracking-tight">
            Twiggy Genie
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Your personal AI food ordering companion
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#111827] p-7 shadow-2xl shadow-black/20 sm:p-9">
          <div className="mb-7">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-emerald-400">
              <Sparkles size={16} />
              Welcome back
            </div>

            <h2 className="text-2xl font-bold">Sign in to your account</h2>

            <p className="mt-2 text-sm text-slate-400">
              Continue discovering delicious food.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Email address
              </label>

              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#090d18] px-4 focus-within:border-emerald-500/60">
                <Mail size={18} className="text-slate-500" />

                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-slate-600"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Password
              </label>

              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#090d18] px-4 focus-within:border-emerald-500/60">
                <LockKeyhole size={18} className="text-slate-500" />

                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-slate-600"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((previous) => !previous)}
                  className="text-slate-500 transition hover:text-white"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 font-semibold text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Signing in...
                </>
              ) : (
                "Sign in"
              )}
            </button>
          </form>

          <p className="mt-7 text-center text-sm text-slate-400">
            Don't have an account?{" "}
            <Link
              to="/register"
              className="font-semibold text-emerald-400 hover:text-emerald-300"
            >
              Create account
            </Link>
          </p>
        </div>

        <p className="mt-7 text-center text-xs text-slate-600">
          Discover food. Chat naturally. Order confidently.
        </p>
      </div>
    </div>
  );
}
