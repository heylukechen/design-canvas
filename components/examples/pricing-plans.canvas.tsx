import { PricingPlans } from "./pricing-plans"

export const card = { name: "Pricing plans", width: 560 }

export default function Card() {
  return (
    <PricingPlans
      plans={[
        {
          name: "Starter",
          price: "$0",
          note: "a month",
          features: ["3 projects", "1 GB of storage", "Email support"],
        },
        {
          name: "Team",
          price: "$12",
          note: "a person, a month",
          features: ["Unlimited projects", "50 GB of storage", "Chat support"],
          featured: true,
        },
      ]}
    />
  )
}
