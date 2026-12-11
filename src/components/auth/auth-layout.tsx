import Image from "next/image";

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="auth-page">
    <section className="auth-brand-panel"><div className="auth-brand-content">
      <Image className="auth-logo" src="/branding/sarion-stays-logo.png" width={250} height={250} alt="Sarion Stays" priority />
      <h1>Thoughtful stays,<br />beautifully managed.</h1><p>A private workspace for properties, people, and everyday hospitality operations.</p>
    </div></section>
    <section className="auth-form-panel">{children}</section>
  </main>;
}
