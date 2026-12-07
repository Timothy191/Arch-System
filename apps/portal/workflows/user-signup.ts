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

import { createServiceRoleClient } from '@repo/supabase/service-role';
import { dispatchOperationalAlert } from '@repo/utils/novu';
import { sleep } from 'workflow';
import { logError } from '@/lib/errors/error-logger';

export interface SignupNotificationResult {
  sent: boolean;
  provider: 'novu' | 'unconfigured';
  template: string;
  transactionId?: string;
  timestamp: string;
}

// Step 1: Lookup or verify employee profile record
async function createUser(email: string) {
  'use step';

  try {
    const supabase = createServiceRoleClient();
    const { data, error } = await supabase
      .from('employees')
      .select('id, employee_code, full_name')
      .eq('employee_code', email)
      .maybeSingle();

    if (error && error.code !== '42P01') {
      logError(error, { context: 'create_user_step', email });
    }

    const row = data as { id?: string; employee_code?: string; full_name?: string } | null;
    return {
      id: row?.id || `usr_${Date.now()}`,
      email,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    logError(err, { context: 'create_user_step', email });
    return {
      id: `usr_${Date.now()}`,
      email,
      createdAt: new Date().toISOString(),
    };
  }
}

async function dispatchSignupNotification(
  user: { id: string; email: string },
  workflowId: string,
  template: string,
  auditAction: string
): Promise<SignupNotificationResult> {
  const timestamp = new Date().toISOString();
  let sent = false;
  let provider: 'novu' | 'unconfigured' = 'unconfigured';
  let transactionId: string | undefined;

  if (process.env.NOVU_API_KEY?.trim()) {
    provider = 'novu';
    try {
      const receipt = await dispatchOperationalAlert({
        subscriberId: user.id,
        workflowId,
        payload: {
          email: user.email,
          userId: user.id,
          template,
        },
      });
      sent = receipt.acknowledged;
      transactionId = receipt.transactionId;
    } catch (err) {
      logError(err, { context: `user_signup_${template}`, userId: user.id });
    }
  }

  try {
    const supabase = createServiceRoleClient();
    const { error } = await supabase.from('audit_logs').insert({
      action: auditAction,
      table_name: 'employees',
      new_data: {
        user_id: user.id,
        email: user.email,
        template,
        provider,
        sent,
        ...(transactionId ? { transaction_id: transactionId } : {}),
      },
    });
    if (error && error.code !== '42P01') {
      logError(error, { context: `user_signup_audit_${template}`, userId: user.id });
    }
  } catch (err) {
    logError(err, { context: `user_signup_audit_${template}`, userId: user.id });
  }

  return {
    sent,
    provider,
    template,
    ...(transactionId ? { transactionId } : {}),
    timestamp,
  };
}

// Step 2: Send welcome email
async function sendWelcomeEmail(user: { id: string; email: string }) {
  'use step';
  return dispatchSignupNotification(user, 'user-welcome', 'welcome-v1', 'USER_WELCOME_EMAIL');
}

// Step 3: Send onboarding follow-up email
async function sendOnboardingEmail(user: { id: string; email: string }) {
  'use step';
  return dispatchSignupNotification(
    user,
    'user-onboarding-quickstart',
    'onboarding-quickstart',
    'USER_ONBOARDING_EMAIL'
  );
}

/**
 * Autonomous Durable User Signup Workflow
 * - Step 1: Verify employee profile
 * - Step 2: Dispatch welcome notification
 * - Sleep: Suspends serverless compute for 5 seconds
 * - Step 3: Dispatch onboarding follow-up after the delay
 */
export async function handleUserSignup(email: string) {
  'use workflow';

  const user = await createUser(email);
  const welcomeResult = await sendWelcomeEmail(user);

  await sleep('5s');

  const onboardingResult = await sendOnboardingEmail(user);
  return {
    userId: user.id,
    status: 'onboarded',
    welcomeSent: welcomeResult.sent,
    onboardingSent: onboardingResult.sent,
  };
}
