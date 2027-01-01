export const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export const clock = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
export const day = (d: Date) => d.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })
export const percent = (v: number) => Math.round(v * 100)
