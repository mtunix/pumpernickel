import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'

// Follow the phone's light/dark setting (shadcn's dark theme is switched by the "dark" class).
const darkMode = window.matchMedia('(prefers-color-scheme: dark)')
const applyTheme = () => document.documentElement.classList.toggle('dark', darkMode.matches)
applyTheme()
darkMode.addEventListener('change', applyTheme)

createRoot(document.getElementById('root')!).render(<App />)
