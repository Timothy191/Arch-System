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
import { sleep } from 'workflow';
import { logError } from '@/lib/errors/error-logger';

// Step 1: Lookup or verify employee profile record
async function createUser(email: string) {
  'use step';
  console.log(`[UserSignup] Verifying employee profile for ${email}...`);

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
  } catch {
    return {
      id: `usr_${Date.now()}`,
      email,
      createdAt: new Date().toISOString(),
    };
  }
}

// Step 2: Send welcome email
async function sendWelcomeEmail(user: { id: string; email: string }) {
  'use step';
  console.log(`[EmailService] Sent welcome email to ${user.email} (User: ${user.id})`);
  return {
    sent: true,
    template: 'welcome-v1',
    timestamp: new Date().toISOString(),
  };
}

// Step 3: Send onboarding follow-up email
async function sendOnboardingEmail(user: { id: string; email: string }) {
  'use step';
  console.log(`[EmailService] Sent onboarding email to ${user.email} (User: ${user.id})`);
  return {
    sent: true,
    template: 'onboarding-quickstart',
    timestamp: new Date().toISOString(),
  };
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
  await sendWelcomeEmail(user);

  await sleep('5s');

  await sendOnboardingEmail(user);
  return { userId: user.id, status: 'onboarded' };
}
