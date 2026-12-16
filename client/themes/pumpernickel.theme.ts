// Pumpernickel, the default theme: the colours of the logo. Kraft-paper and cream surfaces with rye-brown text; the
// accent is the plate brown in light mode and kraft in dark mode, on a pumpernickel near-black.
import { defineTheme } from './define.ts'

export default defineTheme({
  id: 'pumpernickel',
  name: 'Pumpernickel',
  light: {
    background: '#fbf8f3', // paper
    foreground: '#24160e', // pumpernickel
    card: '#ffffff',
    'card-foreground': '#24160e',
    popover: '#ffffff',
    'popover-foreground': '#24160e',
    primary: '#6b4528', // the logo's plate top; white text 8.4:1
    'primary-foreground': '#ffffff',
    secondary: '#f3ece1',
    'secondary-foreground': '#3b2618', // rye
    muted: '#f3ece1',
    'muted-foreground': '#756557', // 4.8:1 on muted
    accent: '#f3ece1',
    'accent-foreground': '#3b2618',
    destructive: 'oklch(0.577 0.245 27.325)', // shadcn's red
    success: '#3a742c', // a leaf green for done; white text 5.7:1
    'success-foreground': '#ffffff',
    border: '#e6dccd',
    input: '#e6dccd',
    ring: '#c9a77c', // kraft
    'zone-low': '#c49a68',
    'zone-low-ink': '#24160e',
    'zone-in': '#8a5a33', // toast
    'zone-in-ink': '#ffffff',
    'zone-high': '#4a2e1a',
    'zone-high-ink': '#ffffff',
  },
  dark: {
    background: '#17110d',
    foreground: '#f6ebd6', // cream
    card: '#221a13',
    'card-foreground': '#f6ebd6',
    popover: '#221a13',
    'popover-foreground': '#f6ebd6',
    primary: '#c9a77c', // kraft; rye text 7.8:1
    'primary-foreground': '#24160e',
    secondary: '#2b2118',
    'secondary-foreground': '#f6ebd6',
    muted: '#2b2118',
    'muted-foreground': '#b3a391',
    accent: '#2b2118',
    'accent-foreground': '#f6ebd6',
    destructive: 'oklch(0.704 0.191 22.216)',
    success: '#8cc57a',
    'success-foreground': '#17110d',
    border: '#ffffff1a',
    input: '#ffffff26',
    ring: '#8a5a33',
    'zone-low': '#6e4a2c',
    'zone-low-ink': '#ffffff',
    'zone-in': '#c9a77c',
    'zone-in-ink': '#24160e',
    'zone-high': '#ebd7b5',
    'zone-high-ink': '#24160e',
  },
})
