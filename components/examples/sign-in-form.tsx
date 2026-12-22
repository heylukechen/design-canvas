import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function SignInForm({ product }: { product: string }) {
  return (
    <div className="flex flex-col gap-5 rounded-lg border border-border bg-card p-6 text-card-foreground">
      <header className="flex flex-col gap-1">
        <h3 className="text-xl font-semibold">Welcome back</h3>
        <p className="text-sm text-muted-foreground">Sign in to {product}</p>
      </header>
      <div className="flex flex-col gap-2">
        <Label htmlFor="example-email">Email</Label>
        <Input
          id="example-email"
          type="email"
          placeholder="you@example.com"
          autoComplete="off"
        />
      </div>
      <Button>Continue</Button>
      <p className="text-center text-xs text-muted-foreground">
        New here? Create an account
      </p>
    </div>
  )
}
