export interface BuildCspOptions {
  readonly isProduction: boolean;
  readonly nonce?: string;
  readonly gatewayConnectOrigin?: string;
  readonly reportUri?: string;
}

export function resolveGatewayConnectOrigin(rawGatewayUrl?: string): string;
export function buildCspHeader(options: BuildCspOptions): string;
