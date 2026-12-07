// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

const ALREADY_REDACTED_CORE = '\\[REDACTED(?::[A-Z0-9_]+)?\\]';

interface SecretRedactionRule {
  readonly pattern: RegExp;
  readonly replacement: string;
}

const SECRET_REDACTION_RULES: readonly SecretRedactionRule[] = [
  {
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replacement: '[REDACTED:JWT]',
  },
  {
    pattern: /\b(?:sb_secret|sb_service|sb_anon|sbp)_[A-Za-z0-9_-]{6,}\b/g,
    replacement: '[REDACTED:SUPABASE_KEY]',
  },
  {
    pattern: new RegExp(
      `((?:postgres(?:ql)?):\\/\\/[^:\\s/@]*:)(?!${ALREADY_REDACTED_CORE}@)([^@\\s/]+)@`,
      'gi'
    ),
    replacement: '$1[REDACTED:POSTGRES_DSN]@',
  },
  {
    pattern: new RegExp(
      `((?:rediss?):\\/\\/[^:\\s/@]*:)(?!${ALREADY_REDACTED_CORE}@)([^@\\s/]+)@`,
      'gi'
    ),
    replacement: '$1[REDACTED:REDIS_DSN]@',
  },
  {
    pattern: new RegExp(
      `\\b(Bearer\\s+)(?!${ALREADY_REDACTED_CORE}(?=[\\s,;]|$))([A-Za-z0-9._~+/-]{12,}=*)`,
      'gi'
    ),
    replacement: '$1[REDACTED:BEARER_TOKEN]',
  },
  {
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{6,}\b|\bgithub_pat_[A-Za-z0-9_]{6,}\b/g,
    replacement: '[REDACTED:GITHUB_TOKEN]',
  },
  {
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED:AWS_ACCESS_KEY]',
  },
  {
    pattern: /\b(?:sk-(?:ant-)?[A-Za-z0-9_-]{16,}|sk_(?:live|test)_[A-Za-z0-9_-]{6,})\b/g,
    replacement: '[REDACTED:API_KEY]',
  },
  {
    pattern: new RegExp(
      `\\b([A-Za-z0-9_]*(?:API_KEY|SECRET|PASSWORD|PASSWD|TOKEN|SERVICE_KEY|PRIVATE_KEY)\\s*=\\s*)(?!["']?${ALREADY_REDACTED_CORE}["']?(?=[\\s,;]|$))(?:"[^"]*"|'[^']*'|[^\\s,;]+)`,
      'gi'
    ),
    replacement: '$1[REDACTED:ENV_SECRET]',
  },
];

/**
 * Redacts credentials, tokens, connection-string passwords, and secret
 * environment assignments from log excerpts and verification outputs.
 * Output markers carry a label (e.g. `[REDACTED:JWT]`) and are idempotent.
 */
export function redactSecrets(rawText: string): string {
  if (rawText.length === 0) {
    return rawText;
  }

  let sanitized = rawText;
  for (const rule of SECRET_REDACTION_RULES) {
    sanitized = sanitized.replace(rule.pattern, rule.replacement);
  }
  return sanitized;
}
