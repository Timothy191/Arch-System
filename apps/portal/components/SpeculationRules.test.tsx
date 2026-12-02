import { render } from '@testing-library/react';
import {
  SPECULATION_RULES_JSON,
  SPECULATION_RULES_PAYLOAD,
  SpeculationRules,
} from './SpeculationRules';

describe('SpeculationRules', () => {
  let consoleErrorSpy: jest.SpyInstance;
  const originalConsoleError = console.error;

  beforeEach(() => {
    // SpeculationRules renders a server-side <script type="speculationrules"> element;
    // suppress only React 19's client-mount <script> advisory while preserving real errors.
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      if (
        typeof args[0] === 'string' &&
        args[0].includes('Encountered a script tag while rendering React component')
      ) {
        return;
      }
      originalConsoleError(...args);
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('renders a <script type="speculationrules"> tag with two-tier eagerness (conservative prerender, moderate prefetch)', () => {
    const { container } = render(<SpeculationRules />);
    const scriptEl = container.querySelector('script[type="speculationrules"]');
    expect(scriptEl).not.toBeNull();
    expect(scriptEl?.innerHTML).toBe(SPECULATION_RULES_JSON);

    const parsed = JSON.parse(scriptEl?.innerHTML ?? '{}');
    expect(parsed.prerender[0].eagerness).toBe('conservative');
    expect(parsed.prefetch[0].eagerness).toBe('moderate');
    expect(SPECULATION_RULES_PAYLOAD.prerender[0].where.and[0].href_matches).toContain(
      '/control-room/*'
    );
    expect(SPECULATION_RULES_PAYLOAD.prerender[0].where.and[1].not.href_matches).toContain(
      '/login*'
    );
  });

  it('forwards an optional CSP nonce attribute to the speculationrules script tag', () => {
    const { container } = render(<SpeculationRules nonce="arch-nonce-123" />);
    const scriptEl = container.querySelector('script[type="speculationrules"]');
    expect(scriptEl).not.toBeNull();
    expect(scriptEl?.getAttribute('nonce')).toBe('arch-nonce-123');
  });
});
