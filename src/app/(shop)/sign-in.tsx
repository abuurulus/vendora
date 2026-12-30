"use client"

import Link from "next/link"
import { useState } from "react"
import { ActionForm, Check, CodeField, Field, Submit } from "@/components/form"
import { codeLoginAction, loginAction, registerAction, resetAction, sendCodeAction } from "./account-actions"

const loginField = { name: "login", label: "Email or mobile number", required: true, autoComplete: "username", placeholder: "name@example.com or 01712-345678" } as const

export function SignIn({ next, codes, google }: { next?: string; codes: boolean; google: boolean }) {
  const [mode, setMode] = useState<"password" | "code">("password")
  const [sentTo, setSentTo] = useState("")
  return (
    <>
      {mode === "password" ? (
        <ActionForm key="password" action={loginAction} extra={{ next }} className="space-y-4">
          <Field {...loginField} />
          <Field name="password" label="Password" type="password" required autoComplete="current-password" />
          <Submit className="btn-buy btn-lg w-full" busy="Signing in">Sign in</Submit>
        </ActionForm>
      ) : sentTo ? (
        <ActionForm key="code" action={codeLoginAction} extra={{ login: sentTo, next }} className="space-y-4">
          <p>If {sentTo} has an account, a code is on its way.</p>
          <Field name="code" label="6-digit code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
          <div className="flex items-center gap-4"><Submit busy="Checking">Sign in</Submit><button type="button" className="link" onClick={() => setSentTo("")}>Use another address</button></div>
        </ActionForm>
      ) : <SendCode purpose="LOGIN" onSent={setSentTo} />}
      {codes && (
        <div className="mt-5 flex flex-wrap justify-between gap-x-6 gap-y-2">
          <button type="button" className="link" onClick={() => { setMode(mode === "password" ? "code" : "password"); setSentTo("") }}>{mode === "password" ? "Send me a code instead" : "Use my password instead"}</button>
          {mode === "password" && <Link href="/forgot" className="link">Forgot your password?</Link>}
        </div>
      )}
      {google && <a href={`/api/auth/google?next=${encodeURIComponent(next ?? "")}`} className="btn btn-line mt-5 w-full">Continue with Google</a>}
    </>
  )
}

function SendCode({ purpose, onSent }: { purpose: "LOGIN" | "RESET"; onSent: (login: string) => void }) {
  const [login, setLogin] = useState("")
  return (
    <ActionForm action={sendCodeAction} extra={{ purpose }} onDone={() => onSent(login)} className="space-y-4">
      <Field {...loginField} value={login} onChange={(e) => setLogin(e.target.value)} />
      <Submit busy="Sending">Send me a code</Submit>
    </ActionForm>
  )
}

export function Forgot() {
  const [sentTo, setSentTo] = useState("")
  if (!sentTo) return <SendCode purpose="RESET" onSent={setSentTo} />
  return (
    <ActionForm action={resetAction} extra={{ login: sentTo }} success="Your password was changed" className="space-y-4">
      <p>If {sentTo} has an account, a code is on its way.</p>
      <Field name="code" label="6-digit code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
      <Field name="password" label="New password" type="password" required autoComplete="new-password" hint="At least 10 characters. You will be signed out on other devices." />
      <Submit busy="Saving">Change password</Submit>
    </ActionForm>
  )
}

export function Register({ next, referral }: { next?: string; referral?: string }) {
  return (
    <ActionForm action={registerAction} extra={{ next, referral }} className="space-y-4">
      <Field name="name" label="Name" required autoComplete="name" />
      <Field {...loginField} />
      <Field name="password" label="Password" type="password" required autoComplete="new-password" hint="At least 10 characters." />
      <Check name="marketingOptIn" label="Tell me about offers and new stock" />
      <CodeField />
      <Submit className="btn-buy btn-lg w-full" busy="Creating your account">Create account</Submit>
    </ActionForm>
  )
}
