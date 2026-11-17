import express from 'express'
import { createApp } from './app.ts'
import { openDatabase } from './db.ts'
import { defaultFoodsDbPath } from './foods/store.ts'
import { startReminders } from './reminders.ts'

const port = Number(process.env.PORT ?? 3000)
const db = openDatabase(process.env.DB_PATH ?? 'data/training.db')
const app = createApp(db, { dbPath: defaultFoodsDbPath() })
app.use(express.static('dist')) // the built React app (npm run build)
startReminders(db) // ntfy reminders, if switched on (see README)
app.listen(port, () => console.log(`training listening on port ${port}`))
