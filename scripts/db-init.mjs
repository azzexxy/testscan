#!/usr/bin/env node
/**
 * Applies the schema to DATABASE_URL. The app also does this lazily on first
 * request; this script is here for setting a database up ahead of time.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import postgres from 'postgres'

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL
if (!url) {
  console.error('DATABASE_URL is not set.')
  process.exit(1)
}

const schemaPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'db', 'schema.ts')
const source = readFileSync(schemaPath, 'utf8')
const sqlText = source.slice(source.indexOf('`') + 1, source.lastIndexOf('`'))

const sql = postgres(url, { max: 1, prepare: false, ssl: url.includes('sslmode=disable') ? false : 'require' })
await sql.unsafe(sqlText)
console.log('Schema applied.')
await sql.end()
