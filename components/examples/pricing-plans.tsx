import { Check } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

type Plan = {
  name: string
  price: string
  note: string
  features: string[]
  featured?: boolean
}

export function PricingPlans({ plans }: { plans: Plan[] }) {
  return (
    <div className="grid grid-cols-2 gap-4">
      {plans.map((plan) => (
        <section
          key={plan.name}
          className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5 text-card-foreground"
        >
          <header className="flex items-center justify-between">
            <h3 className="text-base font-medium">{plan.name}</h3>
            {plan.featured && <Badge variant="secondary">Popular</Badge>}
          </header>
          <p className="flex items-baseline gap-1">
            <span className="text-3xl font-semibold">{plan.price}</span>
            <span className="text-sm text-muted-foreground">{plan.note}</span>
          </p>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
            {plan.features.map((feature) => (
              <li key={feature} className="flex items-center gap-2">
                <Check className="size-4 shrink-0" aria-hidden />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
          <Button variant={plan.featured ? "default" : "outline"}>
            Choose {plan.name}
          </Button>
        </section>
      ))}
    </div>
  )
}
