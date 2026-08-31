#!/usr/bin/env node
/** Prints a fresh VAPID key pair for the push notification env vars. */
import webpush from 'web-push'

const keys = webpush.generateVAPIDKeys()
console.log('Add these to .env.local (and to your Vercel project settings):\n')
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`)
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`)
console.log('VAPID_SUBJECT=mailto:you@example.com')
