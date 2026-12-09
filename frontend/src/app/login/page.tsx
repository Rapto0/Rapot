'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock, ShieldCheck, KeyRound, ArrowRight } from 'lucide-react';
import { signIn } from '@/lib/api/auth-api';
import { ApiError } from '@/lib/api/core';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageShell } from '@/components/ui/page-shell';
import { useSession } from '@/lib/hooks/use-session';

function returnDestination(search: string, origin: string) {
    try {
        const next = new URLSearchParams(search).get('next') || '/';
        const destination = new URL(next, origin);
        const path = decodeURIComponent(destination.pathname);
        if (destination.origin === origin && !path.startsWith('//') && !path.startsWith('/\\')
            && path.replace(/\/+$/, '') !== '/login') {
            return destination.pathname + destination.search + destination.hash;
        }
    } catch { /* A malformed return URL falls back to the home page. */ }
    return '/';
}

export default function LoginPage() {
    const router = useRouter();
    const session = useSession();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [targetPath, setTargetPath] = useState('/');
    const [error, setError] = useState('');
    const [pending, setPending] = useState(false);

    useEffect(() => {
        setTargetPath(returnDestination(window.location.search, window.location.origin));
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending) return;
        setPending(true);
        setError('');
        try {
            await signIn(username.trim(), password);
            router.replace(returnDestination(window.location.search, window.location.origin));
        } catch (cause) {
            setError(cause instanceof ApiError && cause.status === 401
                ? 'Kullanıcı adı veya şifre hatalı.'
                : cause instanceof Error ? cause.message : 'Giriş yapılamadı.');
        } finally {
            setPassword('');
            setPending(false);
        }
    }

    if (session && typeof window !== 'undefined') return (
        <PageShell label="Hesap" title="Oturum açık" description="Rapot yönetici oturumunuz etkin durumda.">
            <div className="terminal-panel max-w-md space-y-4 rounded-sm p-5">
                <div className="flex items-center gap-2.5 text-sm">
                    <ShieldCheck aria-hidden="true" className="h-5 w-5 text-profit" />
                    <span className="font-medium text-foreground">
                        Etkin kullanıcı: <span className="font-mono">{session.user.username}</span>
                    </span>
                </div>
                <Link
                    href={returnDestination(window.location.search, window.location.origin)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-sm border border-brand/60 bg-brand px-4 text-xs font-semibold text-white transition-colors hover:bg-brand/90"
                >
                    <span>Terminale dön</span>
                    <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>
            </div>
        </PageShell>
    );

    return (
        <PageShell
            label="Kimlik Doğrulama"
            title="Giriş yap"
            description="Kişisel terminalinize yönetici hesabınızla giriş yapın. Piyasa verileri, grafikler, tarayıcı, ekonomik takvim, araştırmalar ve alarm yönetimi özel erişim gerektirir."
        >
            <div className="mx-auto grid w-full max-w-4xl gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
                <form onSubmit={submit} className="terminal-panel flex w-full flex-col gap-4 rounded-sm p-6">
                    <div className="flex items-center justify-between gap-3 border-b border-border pb-3.5">
                        <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 items-center justify-center rounded-sm border border-brand/40 bg-brand/15 text-brand">
                                <Lock aria-hidden="true" className="h-4 w-4" />
                            </span>
                            <div>
                                <div className="text-sm font-semibold text-foreground">Yönetici Oturumu</div>
                                <div className="text-xs text-muted-foreground">Rapot Kurumsal Piyasa Terminali</div>
                            </div>
                        </div>
                        {targetPath !== '/' && (
                            <span className="mono-numbers max-w-[11rem] truncate rounded-sm border border-border bg-base px-2 py-1 text-[11px] text-muted-foreground" title={targetPath}>
                                Hedef: {targetPath}
                            </span>
                        )}
                    </div>

                    <label className="space-y-1.5 text-xs font-medium text-foreground">
                        <span className="label-uppercase block">Kullanıcı adı</span>
                        <Input
                            name="username"
                            value={username}
                            onChange={(event) => setUsername(event.target.value)}
                            autoComplete="username"
                            required
                            disabled={pending}
                            className="h-10 bg-base focus-visible:border-brand"
                            placeholder="Yönetici kullanıcı adınız"
                        />
                    </label>

                    <label className="space-y-1.5 text-xs font-medium text-foreground">
                        <span className="label-uppercase block">Şifre</span>
                        <div className="relative">
                            <Input
                                name="password"
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                autoComplete="current-password"
                                required
                                disabled={pending}
                                className="h-10 bg-base pr-10 focus-visible:border-brand"
                                placeholder="••••••••"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((prev) => !prev)}
                                aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
                            >
                                {showPassword ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
                            </button>
                        </div>
                    </label>

                    {error && (
                        <p role="alert" className="rounded-sm border border-loss/40 bg-loss/10 px-3 py-2 text-xs font-medium text-loss">
                            {error}
                        </p>
                    )}

                    <Button type="submit" variant="brand" disabled={pending} className="mt-1 h-10 w-full">
                        {pending ? 'Giriş yapılıyor…' : 'Giriş yap'}
                        {!pending && <ArrowRight aria-hidden="true" className="h-4 w-4" />}
                    </Button>

                    <p className="text-xs leading-relaxed text-muted-foreground">
                        Oturumunuz güvenli HttpOnly çerez ile korunur; sayfa yenilemelerinde ve yeni sekmelerde oturum süreniz dolana kadar geçerlidir.
                    </p>
                </form>

                <aside className="space-y-3 rounded-sm border border-border bg-surface p-4 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-foreground">
                        <KeyRound aria-hidden="true" className="h-4 w-4 text-brand" />
                        <span>Oturum Güvenlik Mimarisi</span>
                    </div>
                    <ul className="space-y-2.5 text-muted-foreground">
                        <li className="rounded-sm border border-border bg-base/70 p-2.5">
                            <div className="font-medium text-foreground">HttpOnly; SameSite=Lax Çerez</div>
                            <div className="mt-0.5 text-[11px]">JavaScript üzerinden erişilemeyen sunucu imzalı oturum saklama.</div>
                        </li>
                        <li className="rounded-sm border border-border bg-base/70 p-2.5">
                            <div className="font-medium text-foreground">Çift Gönderimli CSRF Koruması</div>
                            <div className="mt-0.5 text-[11px]">Durum değiştiren tüm işlemlerde başlık ve çerez eşleşmesi zorunludur.</div>
                        </li>
                        <li className="rounded-sm border border-border bg-base/70 p-2.5">
                            <div className="font-medium text-foreground">30 sn Yalıtılmış WS Bileti</div>
                            <div className="mt-0.5 text-[11px]">Gerçek zamanlı soket bağlantıları tek kullanımlık kısa ömürlü bilet kullanır.</div>
                        </li>
                    </ul>
                </aside>
            </div>
        </PageShell>
    );
}
