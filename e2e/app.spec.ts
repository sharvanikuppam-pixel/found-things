import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SAMPLE_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

function makeTestJwt(uid: string, email: string, name: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
    'base64url'
  );
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      iss: 'https://securetoken.google.com/demo-lost-found',
      aud: 'demo-lost-found',
      auth_time: nowSec,
      user_id: uid,
      sub: uid,
      iat: nowSec,
      exp: nowSec + 3600,
      email,
      email_verified: true,
      name,
    })
  ).toString('base64url');
  return `${header}.${payload}.e2esig`;
}

async function setupFirebaseAuthRoutes(page: Page) {
  const users = new Map<string, { uid: string; email: string; name: string }>([
    [
      'finder@example.com',
      { uid: 'uid-finder', email: 'finder@example.com', name: 'Jordan Finder' },
    ],
    [
      'admin@example.com',
      { uid: 'uid-admin', email: 'admin@example.com', name: 'Platform Admin' },
    ],
  ]);

  let activeUser: { uid: string; email: string; name: string } | null = null;

  await page.route('https://identitytoolkit.googleapis.com/**', async (route) => {
    const url = route.request().url();
    const postData = route.request().postDataJSON() as Record<string, string> | null;

    if (url.includes(':signUp')) {
      const email = (postData?.email || 'owner@example.com').toLowerCase();
      const uid = `uid-${email.split('@')[0]}`;
      activeUser = { uid, email, name: email.split('@')[0] };
      users.set(email, activeUser);
      const token = makeTestJwt(uid, email, activeUser.name);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          idToken: token,
          email,
          refreshToken: `refresh-${uid}`,
          expiresIn: '3600',
          localId: uid,
        }),
      });
      return;
    }

    if (url.includes(':signInWithPassword')) {
      const email = (postData?.email || '').toLowerCase();
      const found = users.get(email) ?? {
        uid: `uid-${email.split('@')[0]}`,
        email,
        name: email.split('@')[0],
      };
      activeUser = found;
      const token = makeTestJwt(found.uid, found.email, found.name);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          idToken: token,
          email: found.email,
          displayName: found.name,
          refreshToken: `refresh-${found.uid}`,
          expiresIn: '3600',
          localId: found.uid,
          registered: true,
        }),
      });
      return;
    }

    if (url.includes(':update')) {
      if (activeUser && postData?.displayName) {
        activeUser.name = postData.displayName;
        users.set(activeUser.email, activeUser);
      }
      const u = activeUser ?? { uid: 'uid-unknown', email: 'u@example.com', name: 'User' };
      const token = makeTestJwt(u.uid, u.email, u.name);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          localId: u.uid,
          email: u.email,
          displayName: u.name,
          idToken: token,
          refreshToken: `refresh-${u.uid}`,
          expiresIn: '3600',
        }),
      });
      return;
    }

    if (url.includes(':lookup')) {
      const u = activeUser ?? { uid: 'uid-unknown', email: 'u@example.com', name: 'User' };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          users: [
            {
              localId: u.uid,
              email: u.email,
              displayName: u.name,
              emailVerified: true,
            },
          ],
        }),
      });
      return;
    }

    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.route('https://securetoken.googleapis.com/**', async (route) => {
    const u = activeUser ?? { uid: 'uid-unknown', email: 'u@example.com', name: 'User' };
    const token = makeTestJwt(u.uid, u.email, u.name);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: token,
        expires_in: '3600',
        token_type: 'Bearer',
        refresh_token: `refresh-${u.uid}`,
        id_token: token,
        user_id: u.uid,
        project_id: 'demo-lost-found',
      }),
    });
  });
}

test.describe('Lost & Found Detective End-to-End Workflows', () => {
  async function assertWcag22Aa(page: Page) {
    // Allow CSS fade-in (250ms) and route transitions to settle at opacity: 1
    await page.waitForTimeout(320);
    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(scan.violations).toEqual([]);
  }

  test('full recovery lifecycle & WCAG 2.2 AA axe-core browser check across all key pages', async ({ page }) => {
    await setupFirebaseAuthRoutes(page);

    // 1. Landing page & live axe-core check (including rendered color-contrast)
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Reuniting Lost Belongings/i })
    ).toBeVisible();
    await assertWcag22Aa(page);

    // Browse directory accessibility check
    await page.goto('/browse');
    await expect(
      page.getByRole('heading', { name: /Browse Lost & Found Reports/i })
    ).toBeVisible();
    await assertWcag22Aa(page);

    // 2. Register as lost-item owner & report lost item with photo + AI preview
    await page.getByRole('link', { name: 'Create Account' }).click();
    await assertWcag22Aa(page);
    await page.getByLabel('Full Name').fill('Sam Owner');
    await page.getByLabel('Email Address').fill('owner@example.com');
    await page.getByLabel('Password').fill('Secret123!');
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(page.getByRole('heading', { name: /Welcome, Sam Owner/i })).toBeVisible();
    await assertWcag22Aa(page);

    await page.getByRole('link', { name: 'Report Lost' }).first().click();
    await assertWcag22Aa(page);
    await page.getByLabel(/Item Name/i).fill('Black Fossil Leather Wallet');
    await page.getByLabel(/Category/i).selectOption('Wallet & Cards');
    await page
      .getByLabel(/Description/i)
      .fill('Lost a black Fossil leather bifold wallet near Union Station concourse.');
    await page
      .getByLabel(/Approximate Area/i)
      .fill('Union Station West Hall');
    await page
      .getByLabel(/Additional Identifying Characteristics/i)
      .fill('University student card ending in 9912 inside inner sleeve.');

    await page.locator('#item-image').setInputFiles({
      name: 'wallet.png',
      mimeType: 'image/png',
      buffer: SAMPLE_PNG,
    });

    await page.getByRole('button', { name: /Preview AI Analysis/i }).click();
    await expect(page.getByText(/Black Fossil pebbled leather bifold wallet/i)).toBeVisible();

    await page.getByRole('button', { name: /Submit Lost Item Report/i }).click();
    await expect(page.getByRole('heading', { name: /Lost Item Report Published/i })).toBeVisible();
    await expect(page.getByText(/Agentic Workflow Execution Trace/i)).toBeVisible();

    // Non-admin cannot access /admin
    await page.goto('/admin');
    await expect(
      page.getByRole('heading', { name: /Administrator Access Required/i })
    ).toBeVisible();

    // Sign out
    await page.getByRole('button', { name: /Sign Out/i }).click();

    // 3. Login as finder & report matching found item
    await page.goto('/login');
    await page.getByLabel('Email Address').fill('finder@example.com');
    await page.getByLabel('Password').fill('Secret123!');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: /Welcome,/i })).toBeVisible({
      timeout: 12_000,
    });

    await page.getByRole('link', { name: 'Report Found' }).first().click();
    await page.getByLabel(/Item Name/i).fill('Fossil Black Wallet');
    await page.getByLabel(/Category/i).selectOption('Wallet & Cards');
    await page
      .getByLabel(/Description/i)
      .fill('Found a black Fossil leather bifold wallet on a bench at Union Station.');
    await page.getByLabel(/Approximate Area/i).fill('Union Station West Hall');
    await page
      .getByLabel(/Additional Identifying Characteristics/i)
      .fill('Student ID card ending in 9912 inside.');
    await page.locator('#item-image').setInputFiles({
      name: 'found-wallet.png',
      mimeType: 'image/png',
      buffer: SAMPLE_PNG,
    });

    await page.getByRole('button', { name: /Submit Found Item Report/i }).click();
    await expect(
      page.getByRole('heading', { name: /Found Item Report Published/i })
    ).toBeVisible();

    await page.getByRole('button', { name: /Sign Out/i }).click();

    // 4. Sign back in as owner, view match breakdown, and submit ownership claim
    await page.goto('/login');
    await page.getByLabel('Email Address').fill('owner@example.com');
    await page.getByLabel('Password').fill('Secret123!');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await page.getByRole('link', { name: 'Matches' }).first().click();
    await expect(page.getByText(/% Match/i)).toBeVisible();
    await expect(page.getByText(/Weighted Dimension Breakdown/i)).toBeVisible();
    await assertWcag22Aa(page);

    await page.getByRole('button', { name: /Request Ownership Verification/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await assertWcag22Aa(page);
    await page
      .getByLabel(/Private Identifying Details/i)
      .fill('Student ID card inside ending in 9912 and silver Fossil emblem.');
    await page.getByRole('button', { name: /Submit Verification Claim/i }).click();
    await expect(
      page.getByRole('heading', { name: /Verification Request Submitted/i })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();

    // Check Notification Center & mark all read
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
    await assertWcag22Aa(page);
    await page.getByRole('button', { name: /Mark All Read/i }).click();

    await page.getByRole('button', { name: /Sign Out/i }).click();

    // 5. Sign in as admin, review claim, approve, and mark recovered
    await page.goto('/login');
    await assertWcag22Aa(page);
    await page.getByLabel('Email Address').fill('admin@example.com');
    await page.getByLabel('Password').fill('Secret123!');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await page.getByRole('link', { name: 'Admin' }).click();
    await expect(
      page.getByRole('heading', { name: /Verification & Analytics Dashboard/i })
    ).toBeVisible();
    await expect(page.getByText(/Student ID card inside ending in 9912/i)).toBeVisible();
    await assertWcag22Aa(page);

    await page.getByRole('button', { name: 'Approve' }).first().click();
    await expect(page.getByText(/No claims match the selected filter/i)).toBeVisible();

    await page.getByLabel('Filter claims by status').selectOption('approved');
    await expect(page.getByText(/Student ID card inside ending in 9912/i)).toBeVisible();
    await page.getByRole('button', { name: 'Mark Recovered' }).first().click();

    await page.getByRole('tab', { name: 'Audit Logs' }).click();
    await expect(page.getByText('claim_recovered')).toBeVisible();

    // 6. Verify Browse search + category filter
    await page.goto('/browse');
    await page.getByLabel('Search reports').fill('Fossil');
    await page.getByLabel('Filter by category').selectOption('Wallet & Cards');
    await expect(page.getByRole('heading', { level: 2, name: /Fossil/i }).first()).toBeVisible();

    // 7. Mobile responsiveness (390x844) + Mobile menu + axe-core check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Open navigation menu/i })).toBeVisible();
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await expect(page.locator('#mobile-menu')).toBeVisible();
    await assertWcag22Aa(page);

    // 8. 200% zoom layout check (640x480 logical viewport simulating 200% zoom on 1280px screen)
    await page.setViewportSize({ width: 640, height: 480 });
    await page.goto('/');
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasHorizontalOverflow).toBe(false);
  });
});
