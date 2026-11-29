import crypto from 'crypto';
import type {
  AuthBootstrapStatus,
  EmailDeliveryMode,
  RoleApprovalStatus,
  UserProfile,
  UserRole,
} from '../src/types/rag.ts';
import { ORGANIZATIONS } from './corpus.ts';

const VALID_ROLES: UserRole[] = ['Admin', 'Clinician', 'HR', 'Intern'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_OTP_ATTEMPTS = 5;

const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface StoredUserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  orgId: string;
  emailVerified: boolean;
  requestedRole: UserRole;
  approvedRole: UserRole | null;
  roleStatus: RoleApprovalStatus;
  roleReviewedBy: string | null;
  roleReviewedAt: string | null;
  createdAt: string;
  otpHash: string | null;
  otpExpiresAt: number | null;
  otpAttempts: number;
}

interface ActiveSession {
  tokenId: string;
  userId: string;
  expiresAt: number;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function hashOtp(email: string, code: string): string {
  return crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(`${normalizeEmail(email)}:${code.trim()}`)
    .digest('hex');
}

function verifyOtpHash(email: string, code: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOtp(email, code), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signSessionToken(tokenId: string): string {
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(tokenId)
    .digest('hex');
  return `${tokenId}.${sig}`;
}

function parseVerifiedTokenId(bearerToken: string): string | null {
  const parts = bearerToken.split('.');
  if (parts.length !== 2) return null;
  const [tokenId, providedSig] = parts;
  if (!tokenId || !providedSig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(tokenId)
    .digest('hex');
  const a = Buffer.from(providedSig, 'hex');
  const b = Buffer.from(expectedSig, 'hex');
  if (a.length !== b.length || a.length === 0) return null;
  return crypto.timingSafeEqual(a, b) ? tokenId : null;
}

function getOrgName(orgId: string): string {
  return ORGANIZATIONS.find((o) => o.id === orgId)?.name ?? orgId;
}

function resolveBrevoSenderEmail(): string | null {
  const configured =
    process.env.BREVO_SENDER_EMAIL?.trim() || process.env.ADMIN_EMAIL?.trim();
  if (!configured || !EMAIL_REGEX.test(configured)) return null;
  return configured;
}

function hasBrevoConfigured(): boolean {
  const key = process.env.BREVO_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !key.startsWith('MY_') && resolveBrevoSenderEmail());
}

function hasResendConfigured(): boolean {
  const key = process.env.RESEND_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !key.startsWith('MY_'));
}

function hasEnvAdminConfigured(): boolean {
  const email = process.env.ADMIN_EMAIL?.trim();
  const pass = process.env.ADMIN_PASSCODE?.trim();
  return Boolean(email && pass && pass.length >= 6);
}

const RESEND_FALLBACK_FROM = 'DocuGuard <onboarding@resend.dev>';
const UNVERIFIABLE_CONSUMER_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
]);

function extractDomain(fromHeader: string): string {
  const angleMatch = fromHeader.match(/<([^>]+)>/);
  const addr = (angleMatch ? angleMatch[1] : fromHeader).trim().toLowerCase();
  const atIdx = addr.lastIndexOf('@');
  return atIdx >= 0 ? addr.slice(atIdx + 1) : '';
}

function resolveResendFromAddress(): string {
  const configured = process.env.RESEND_FROM_EMAIL?.trim();
  if (!configured) return RESEND_FALLBACK_FROM;
  const domain = extractDomain(configured);
  if (!domain || UNVERIFIABLE_CONSUMER_DOMAINS.has(domain)) {
    return RESEND_FALLBACK_FROM;
  }
  return configured;
}

async function sendViaBrevo(
  toEmail: string,
  name: string,
  code: string
): Promise<Response> {
  const senderEmail = resolveBrevoSenderEmail()!;
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || 'DocuGuard';
  const safeName = name.replace(/[<>&"]/g, '');

  return fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY!.trim(),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: {
        name: senderName,
        email: senderEmail,
      },
      to: [
        {
          email: toEmail,
          name: safeName || toEmail,
        },
      ],
      subject: 'Your DocuGuard verification code',
      textContent: `Hello ${safeName},\n\nYour DocuGuard email verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.`,
      htmlContent: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
  <h2 style="margin: 0 0 8px 0; font-size: 18px;">DocuGuard Email Verification</h2>
  <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569;">Hello ${safeName},</p>
  <p style="margin: 0 0 16px 0; font-size: 14px; color: #334155;">Use the 6-digit code below to verify your email address and continue to DocuGuard:</p>
  <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #1d4ed8; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 18px; text-align: center; margin-bottom: 16px;">${code}</div>
  <p style="margin: 0; font-size: 12px; color: #64748b;">This code expires in 10 minutes. Your organization role will activate once an Administrator approves it.</p>
</div>`,
    }),
  });
}

async function sendViaResend(
  fromEmail: string,
  toEmail: string,
  name: string,
  code: string
): Promise<Response> {
  return fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject: 'Your DocuGuard verification code',
      text: `Hello ${name},\n\nYour DocuGuard email verification code is: ${code}\n\nThis code expires in 10 minutes.`,
    }),
  });
}

async function deliverVerificationEmail(
  toEmail: string,
  name: string,
  code: string
): Promise<{
  deliveryMode: EmailDeliveryMode;
  previewCode?: string;
  deliveryNote?: string;
}> {
  // 1. Primary provider: Brevo Transactional Email API (works with verified single sender emails)
  if (hasBrevoConfigured()) {
    const resp = await sendViaBrevo(toEmail, name, code);
    if (resp.ok) {
      return { deliveryMode: 'brevo' };
    }

    const errText = await resp.text().catch(() => '');
    let parsedMessage = errText;
    try {
      const parsed = JSON.parse(errText) as { message?: string };
      if (parsed?.message) parsedMessage = parsed.message;
    } catch {
      // keep raw text
    }

    if (
      resp.status === 401 &&
      /unrecognised ip|unrecognized ip|authorised_ips/i.test(parsedMessage)
    ) {
      throw new Error(
        'Brevo blocked this cloud server IP. Open Brevo → Security → Authorized IPs (https://app.brevo.com/security/authorised_ips) and click "Deactivate blocking", then try again.'
      );
    }

    throw new Error(`Brevo email delivery failed (${resp.status}): ${parsedMessage}`);
  }

  // 2. Secondary fallback: Resend API
  if (hasResendConfigured()) {
    const primaryFrom = resolveResendFromAddress();
    let resp = await sendViaResend(primaryFrom, toEmail, name, code);

    if (resp.status === 403 && primaryFrom !== RESEND_FALLBACK_FROM) {
      resp = await sendViaResend(RESEND_FALLBACK_FROM, toEmail, name, code);
    }

    if (resp.ok) {
      return { deliveryMode: 'resend' };
    }

    const errText = await resp.text().catch(() => '');
    if (resp.status === 403) {
      return {
        deliveryMode: 'preview',
        previewCode: code,
        deliveryNote:
          'Resend sandbox only delivers to your own Resend account email until a custom domain is verified. Configure BREVO_API_KEY + BREVO_SENDER_EMAIL in Settings → Secrets to email any user, or use this preview code.',
      };
    }

    throw new Error(
      `Failed to send verification email (${resp.status}): ${errText.slice(0, 160)}`
    );
  }

  // 3. Preview fallback when no email provider secret is set
  return {
    deliveryMode: 'preview',
    previewCode: code,
    deliveryNote:
      'Email preview mode (add BREVO_API_KEY & BREVO_SENDER_EMAIL in Settings → Secrets for real inbox delivery).',
  };
}

class AuthStore {
  private usersByEmail: Map<string, StoredUserRecord> = new Map();
  private usersById: Map<string, StoredUserRecord> = new Map();
  private sessions: Map<string, ActiveSession> = new Map();
  private adminClaimed = false;

  public getBootstrapStatus(): AuthBootstrapStatus {
    const envAdmin = hasEnvAdminConfigured();
    const hasApprovedAdmin =
      envAdmin ||
      this.adminClaimed ||
      Array.from(this.usersById.values()).some(
        (u) => u.approvedRole === 'Admin' && u.roleStatus === 'approved'
      );
    const emailDeliveryMode: EmailDeliveryMode = hasBrevoConfigured()
      ? 'brevo'
      : hasResendConfigured()
      ? 'resend'
      : 'preview';
    return {
      adminConfigured: hasApprovedAdmin,
      envAdminConfigured: envAdmin,
      emailDeliveryMode,
    };
  }

  public toProfile(user: StoredUserRecord): UserProfile {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      orgId: user.orgId,
      orgName: getOrgName(user.orgId),
      emailVerified: user.emailVerified,
      requestedRole: user.requestedRole,
      approvedRole: user.approvedRole,
      roleStatus: user.roleStatus,
      roleReviewedBy: user.roleReviewedBy,
      roleReviewedAt: user.roleReviewedAt,
      createdAt: user.createdAt,
    };
  }

  private createSession(userId: string): string {
    const tokenId = crypto.randomBytes(24).toString('hex');
    this.sessions.set(tokenId, {
      tokenId,
      userId,
      expiresAt: Date.now() + SESSION_TTL_MS,
    });
    return signSessionToken(tokenId);
  }

  public getSessionUser(authHeader: string | undefined): UserProfile | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const rawToken = authHeader.slice(7).trim();
    const tokenId = parseVerifiedTokenId(rawToken);
    if (!tokenId) return null;

    const session = this.sessions.get(tokenId);
    if (!session) return null;
    if (session.expiresAt < Date.now()) {
      this.sessions.delete(tokenId);
      return null;
    }

    const user = this.usersById.get(session.userId);
    if (!user || !user.emailVerified) return null;
    return this.toProfile(user);
  }

  public revokeSession(authHeader: string | undefined): void {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return;
    const tokenId = parseVerifiedTokenId(authHeader.slice(7).trim());
    if (tokenId) {
      this.sessions.delete(tokenId);
    }
  }

  /**
   * One-time First-Run Admin claim route. Locks immediately once claimed or when ADMIN_PASSCODE is configured.
   */
  public bootstrapFirstAdmin(input: {
    name: string;
    email: string;
    password: string;
    orgId?: string;
  }): { token: string; user: UserProfile } {
    if (this.getBootstrapStatus().adminConfigured) {
      throw new Error('Admin account has already been configured. Please sign in.');
    }

    const name = input.name.trim();
    const email = normalizeEmail(input.email);
    const password = input.password;
    const orgId = ORGANIZATIONS.some((o) => o.id === input.orgId)
      ? input.orgId!
      : 'org_mercy';

    if (name.length < 2) throw new Error('Full name must be at least 2 characters.');
    if (!EMAIL_REGEX.test(email)) throw new Error('Enter a valid email address.');
    if (password.length < 8) throw new Error('Password must be at least 8 characters.');
    if (this.usersByEmail.has(email)) {
      throw new Error('An account with this email already exists.');
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const record: StoredUserRecord = {
      id: `usr_admin_${crypto.randomBytes(6).toString('hex')}`,
      name,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      orgId,
      emailVerified: true,
      requestedRole: 'Admin',
      approvedRole: 'Admin',
      roleStatus: 'approved',
      roleReviewedBy: 'System Bootstrap',
      roleReviewedAt: now,
      createdAt: now,
      otpHash: null,
      otpExpiresAt: null,
      otpAttempts: 0,
    };

    this.usersByEmail.set(email, record);
    this.usersById.set(record.id, record);
    this.adminClaimed = true;

    const token = this.createSession(record.id);
    return { token, user: this.toProfile(record) };
  }

  /**
   * Registers a new user with hashed password, pending role request, and 6-digit email verification code.
   */
  public async signup(input: {
    name: string;
    email: string;
    password: string;
    orgId: string;
    requestedRole: UserRole;
  }): Promise<{
    email: string;
    deliveryMode: EmailDeliveryMode;
    previewCode?: string;
    deliveryNote?: string;
    expiresInSeconds: number;
  }> {
    const name = input.name.trim();
    const email = normalizeEmail(input.email);
    const password = input.password;
    const orgId = ORGANIZATIONS.some((o) => o.id === input.orgId)
      ? input.orgId
      : 'org_mercy';
    const requestedRole = VALID_ROLES.includes(input.requestedRole)
      ? input.requestedRole
      : 'Intern';

    if (name.length < 2) throw new Error('Full name must be at least 2 characters.');
    if (!EMAIL_REGEX.test(email)) throw new Error('Please enter a valid email address.');
    if (password.length < 8) throw new Error('Password must be at least 8 characters long.');

    const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    if (envEmail && email === envEmail) {
      throw new Error(
        'This email is already configured as the Administrator account. Switch to Sign In and enter your Admin email and passcode.'
      );
    }

    const existing = this.usersByEmail.get(email);
    if (existing && existing.emailVerified) {
      throw new Error('An account with this email already exists. Please switch to Sign In instead.');
    }

    const { hash, salt } = hashPassword(password);
    const code = String(crypto.randomInt(100000, 999999));

    const record: StoredUserRecord = {
      id: existing ? existing.id : `usr_${crypto.randomBytes(6).toString('hex')}`,
      name,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      orgId,
      emailVerified: false,
      requestedRole,
      approvedRole: null,
      roleStatus: 'pending',
      roleReviewedBy: null,
      roleReviewedAt: null,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
      otpHash: hashOtp(email, code),
      otpExpiresAt: Date.now() + OTP_TTL_MS,
      otpAttempts: 0,
    };

    const previousRecord = existing ? { ...existing } : null;
    this.usersByEmail.set(email, record);
    this.usersById.set(record.id, record);

    try {
      const delivery = await deliverVerificationEmail(email, name, code);
      return {
        email,
        deliveryMode: delivery.deliveryMode,
        previewCode: delivery.previewCode,
        deliveryNote: delivery.deliveryNote,
        expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
      };
    } catch (err) {
      if (previousRecord) {
        this.usersByEmail.set(email, previousRecord);
        this.usersById.set(previousRecord.id, previousRecord);
      } else {
        this.usersByEmail.delete(email);
        this.usersById.delete(record.id);
      }
      throw err;
    }
  }

  public async resendVerificationCode(emailInput: string): Promise<{
    email: string;
    deliveryMode: EmailDeliveryMode;
    previewCode?: string;
    deliveryNote?: string;
    expiresInSeconds: number;
  }> {
    const email = normalizeEmail(emailInput);
    const user = this.usersByEmail.get(email);
    if (!user) {
      throw new Error('Account not found for this email address.');
    }
    if (user.emailVerified) {
      throw new Error('This email address is already verified. Please sign in.');
    }

    const code = String(crypto.randomInt(100000, 999999));
    user.otpHash = hashOtp(email, code);
    user.otpExpiresAt = Date.now() + OTP_TTL_MS;
    user.otpAttempts = 0;

    const delivery = await deliverVerificationEmail(email, user.name, code);
    return {
      email,
      deliveryMode: delivery.deliveryMode,
      previewCode: delivery.previewCode,
      deliveryNote: delivery.deliveryNote,
      expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
    };
  }

  public verifyEmailCode(emailInput: string, codeInput: string): {
    token: string;
    user: UserProfile;
  } {
    const email = normalizeEmail(emailInput);
    const code = codeInput.trim();
    const user = this.usersByEmail.get(email);
    if (!user) {
      throw new Error('Account not found.');
    }
    if (user.emailVerified) {
      const token = this.createSession(user.id);
      return { token, user: this.toProfile(user) };
    }
    if (!user.otpHash || !user.otpExpiresAt) {
      throw new Error('No active verification code found. Please request a new code.');
    }
    if (Date.now() > user.otpExpiresAt) {
      user.otpHash = null;
      throw new Error('Verification code expired. Please request a new code.');
    }
    if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
      user.otpHash = null;
      throw new Error('Too many invalid attempts. Please request a new verification code.');
    }

    const valid = verifyOtpHash(email, code, user.otpHash);
    if (!valid) {
      user.otpAttempts += 1;
      throw new Error(
        `Invalid verification code. ${Math.max(0, MAX_OTP_ATTEMPTS - user.otpAttempts)} attempt(s) remaining.`
      );
    }

    user.emailVerified = true;
    user.otpHash = null;
    user.otpExpiresAt = null;
    user.otpAttempts = 0;

    const token = this.createSession(user.id);
    return { token, user: this.toProfile(user) };
  }

  /**
   * Checks email & password. Supports env-configured Admin override, guides unregistered emails
   * to Signup, and sends a verification code if an existing account is not yet verified.
   */
  public async login(emailInput: string, passwordInput: string): Promise<
    | { status: 'authenticated'; token: string; user: UserProfile }
    | {
        status: 'verification_required';
        email: string;
        deliveryMode: EmailDeliveryMode;
        previewCode?: string;
        deliveryNote?: string;
      }
    | { status: 'user_not_found'; email: string }
  > {
    const email = normalizeEmail(emailInput);
    if (!EMAIL_REGEX.test(email)) {
      throw new Error('Please enter a valid email address.');
    }
    if (!passwordInput) {
      throw new Error('Please enter your password.');
    }

    // Environment-configured Admin passcode always overrides any claimed fallback
    if (hasEnvAdminConfigured()) {
      const envEmail = normalizeEmail(process.env.ADMIN_EMAIL!);
      const envPass = process.env.ADMIN_PASSCODE!;
      if (email === envEmail) {
        const a = Buffer.from(passwordInput);
        const b = Buffer.from(envPass);
        const matches = a.length === b.length && crypto.timingSafeEqual(a, b);
        if (!matches) {
          throw new Error('Invalid email or password.');
        }

        let adminRecord = this.usersByEmail.get(envEmail);
        if (!adminRecord) {
          const { hash, salt } = hashPassword(envPass);
          const now = new Date().toISOString();
          adminRecord = {
            id: 'usr_env_admin',
            name: 'Workspace Administrator',
            email: envEmail,
            passwordHash: hash,
            passwordSalt: salt,
            orgId: 'org_mercy',
            emailVerified: true,
            requestedRole: 'Admin',
            approvedRole: 'Admin',
            roleStatus: 'approved',
            roleReviewedBy: 'Environment Policy',
            roleReviewedAt: now,
            createdAt: now,
            otpHash: null,
            otpExpiresAt: null,
            otpAttempts: 0,
          };
          this.usersByEmail.set(envEmail, adminRecord);
          this.usersById.set(adminRecord.id, adminRecord);
        } else {
          adminRecord.approvedRole = 'Admin';
          adminRecord.roleStatus = 'approved';
          adminRecord.emailVerified = true;
        }
        const token = this.createSession(adminRecord.id);
        return { status: 'authenticated', token, user: this.toProfile(adminRecord) };
      }
    }

    const user = this.usersByEmail.get(email);
    if (!user) {
      return { status: 'user_not_found', email };
    }

    if (!verifyPassword(passwordInput, user.passwordSalt, user.passwordHash)) {
      throw new Error('Invalid email or password.');
    }

    if (!user.emailVerified) {
      const delivery = await this.resendVerificationCode(email);
      return {
        status: 'verification_required',
        email,
        deliveryMode: delivery.deliveryMode,
        previewCode: delivery.previewCode,
        deliveryNote: delivery.deliveryNote,
      };
    }

    const token = this.createSession(user.id);
    return { status: 'authenticated', token, user: this.toProfile(user) };
  }

  public requestRoleChange(userId: string, requestedRole: UserRole, orgId?: string): UserProfile {
    const user = this.usersById.get(userId);
    if (!user) throw new Error('User not found.');
    if (!VALID_ROLES.includes(requestedRole)) throw new Error('Invalid role selected.');
    const nextOrgId =
      orgId && ORGANIZATIONS.some((o) => o.id === orgId) ? orgId : user.orgId;
    const orgChanged = nextOrgId !== user.orgId;
    user.orgId = nextOrgId;
    user.requestedRole = requestedRole;
    if (orgChanged || user.approvedRole !== requestedRole) {
      user.roleStatus = 'pending';
      user.approvedRole = null;
      user.roleReviewedBy = null;
      user.roleReviewedAt = null;
    }
    return this.toProfile(user);
  }

  public listAllUsers(): UserProfile[] {
    return Array.from(this.usersById.values())
      .map((u) => this.toProfile(u))
      .sort((a, b) => {
        if (a.roleStatus === 'pending' && b.roleStatus !== 'pending') return -1;
        if (b.roleStatus === 'pending' && a.roleStatus !== 'pending') return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }

  public reviewUserRole(params: {
    targetUserId: string;
    adminUser: UserProfile;
    decision: 'approve' | 'reject' | 'revoke';
    assignedRole?: UserRole;
  }): UserProfile {
    const target = this.usersById.get(params.targetUserId);
    if (!target) throw new Error('Target user not found.');
    if (target.id === params.adminUser.id && params.decision !== 'approve') {
      throw new Error('Admins cannot revoke their own Administrator role.');
    }

    const now = new Date().toISOString();
    if (params.decision === 'approve') {
      const roleToGrant =
        params.assignedRole && VALID_ROLES.includes(params.assignedRole)
          ? params.assignedRole
          : target.requestedRole;
      target.approvedRole = roleToGrant;
      target.requestedRole = roleToGrant;
      target.roleStatus = 'approved';
      target.roleReviewedBy = `${params.adminUser.name} (${params.adminUser.email})`;
      target.roleReviewedAt = now;
    } else if (params.decision === 'reject') {
      target.approvedRole = null;
      target.roleStatus = 'rejected';
      target.roleReviewedBy = `${params.adminUser.name} (${params.adminUser.email})`;
      target.roleReviewedAt = now;
    } else {
      target.approvedRole = null;
      target.roleStatus = 'pending';
      target.roleReviewedBy = `${params.adminUser.name} (${params.adminUser.email})`;
      target.roleReviewedAt = now;
    }

    return this.toProfile(target);
  }
}

export const authStore = new AuthStore();
