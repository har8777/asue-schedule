import { createHash } from 'node:crypto'
import type { Database } from '../../core/database/database.ts'

const hashToken = (token: string): string => createHash('sha256').update(token).digest('base64url')

/**
 * Ելքի ժամանակ չեղարկված token-ները։ Բազայում պահվում է միայն հեշը (ոչ թե
 * token-ը) և ժամկետը՝ վայրկյաններով, որից հետո տողն այլևս պետք չէ։
 */
export class RevokedTokensRepository {
  private readonly db: Database

  constructor(db: Database) {
    this.db = db
  }

  revoke(token: string, expiresAtSeconds: number): void {
    const now = Math.floor(Date.now() / 1000)
    this.db.run('DELETE FROM revoked_tokens WHERE expires_at < ?', now)
    this.db.run(
      'INSERT INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?) ON CONFLICT(token_hash) DO NOTHING',
      hashToken(token),
      expiresAtSeconds,
    )
  }

  isRevoked(token: string): boolean {
    return this.db.get('SELECT 1 AS found FROM revoked_tokens WHERE token_hash = ?', hashToken(token)) !== undefined
  }
}
