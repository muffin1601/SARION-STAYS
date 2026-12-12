import Image from "next/image";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="auth-page">
    <section className="auth-brand-panel">
      <div className="auth-brand-top">
        <Image className="auth-logo" src="/branding/sarion-stays-logo-light.webp" width={1238} height={1241} alt="Sarion Stays — Stay comfortable. Stay memorable." priority sizes="(max-width: 767px) 96px, 200px" />
      </div>
      <div className="auth-brand-content">
        <p className="auth-kicker">Private host workspace</p>
        <h1>Thoughtful stays,<br /><em>beautifully</em> managed.</h1>
        <p>Your properties, availability and guests — together in one calm place.</p>
      </div>
      <p className="auth-brand-foot">© {new Date().getFullYear()} Sarion Stays</p>
    </section>
    <section className="auth-form-panel"><ThemeSwitcher compact className="auth-theme" />{children}</section>
  </main>;
}
