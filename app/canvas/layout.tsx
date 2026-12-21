import { ThemeProvider } from "next-themes"

// The canvas's light and dark switch (View → Theme) runs on next-themes. In
// an app that already has a ThemeProvider, this one steps aside for it.
export default function CanvasLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </ThemeProvider>
  )
}
