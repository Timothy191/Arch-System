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

export interface DebounceOptions {
  leading?: boolean;
  trailing?: boolean;
  maxWait?: number;
}

export interface ThrottleOptions {
  leading?: boolean;
  trailing?: boolean;
}

export interface ThrottledDebounceOptions {
  throttleMs?: number;
  debounceMs?: number;
  leading?: boolean;
  trailing?: boolean;
}

export interface PollingOptions {
  immediate?: boolean;
  autoStart?: boolean;
}

export interface StorageOptions<T> {
  serializer?: (value: T) => string;
  deserializer?: (raw: string) => T;
  onError?: (error: unknown) => void;
}

export interface ClipboardState {
  value: string | null;
  copied: boolean;
  copy: (text: string) => Promise<boolean>;
  reset: () => void;
}
