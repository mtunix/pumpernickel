import express from 'express'
import { createApp } from './app.ts'
import { openDatabase } from './db.ts'
import { defaultFoodsDbPath } from './foods/store.ts'

const port = Number(process.env.PORT ?? 3000)
const app = createApp(openDatabase(process.env.DB_PATH ?? 'data/training.db'), { dbPath: defaultFoodsDbPath() })
app.use(express.static('dist')) // the built React app (npm run build)
app.listen(port, () => console.log(`training listening on port ${port}`))
