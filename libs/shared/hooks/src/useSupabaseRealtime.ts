'use client';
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

import { useEffect, useRef, useState } from 'react';

export type RealtimeEventType = 'INSERT' | 'UPDATE' | 'DELETE' | '*';

export interface RealtimePayload<T = Record<string, unknown>> {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: T;
  old: Partial<T>;
  table: string;
  schema: string;
}

export interface RealtimeChannelLike<T = Record<string, unknown>> {
  on(
    type: 'postgres_changes',
    filter: {
      event: string;
      schema: string;
      table: string;
      filter?: string;
    },
    callback: (payload: {
      eventType: 'INSERT' | 'UPDATE' | 'DELETE';
      new: T;
      old: Partial<T>;
      table: string;
      schema: string;
    }) => void
  ): RealtimeChannelLike<T>;
  subscribe(callback?: (status: string, err?: Error) => void): RealtimeChannelLike<T>;
}

export interface SupabaseRealtimeClientLike {
  channel(name: string): unknown;
  removeChannel(channel: never): Promise<unknown>;
}

export interface UseSupabaseRealtimeOptions<T = Record<string, unknown>> {
  /** The Supabase client instance */
  supabaseClient: SupabaseRealtimeClientLike | null | undefined;
  /** Name of the PostgreSQL table to subscribe to */
  table: string;
  /** Optional Postgres schema name, defaults to 'public' */
  schema?: string;
  /** Optional filter clause, e.g. `department_id=eq.123` */
  filter?: string;
  /** Event types to listen to: 'INSERT', 'UPDATE', 'DELETE', or '*' */
  event?: RealtimeEventType;
  /** Callback fired on any matched CDC change */
  onChange?: (payload: RealtimePayload<T>) => void;
  /** Callback fired on INSERT events */
  onInsert?: (record: T) => void;
  /** Callback fired on UPDATE events */
  onUpdate?: (newRecord: T, oldRecord: Partial<T>) => void;
  /** Callback fired on DELETE events */
  onDelete?: (oldRecord: Partial<T>) => void;
  /** Callback fired when subscription recovers to SUBSCRIBED after a timeout or channel error */
  onReconnect?: () => void;
  /** Whether the subscription is enabled, defaults to true */
  enabled?: boolean;
}

/**
 * useSupabaseRealtime
 *
 * Declarative hook for PostgreSQL Change Data Capture (CDC) subscriptions.
 * Automatically handles channel lifecycle, filtering, and cleanup on unmount.
 */
let nextChannelSequence = 0;

export function useSupabaseRealtime<T = Record<string, unknown>>({
  supabaseClient,
  table,
  schema = 'public',
  filter,
  event = '*',
  onChange,
  onInsert,
  onUpdate,
  onDelete,
  onReconnect,
  enabled = true,
}: UseSupabaseRealtimeOptions<T>) {
  const [status, setStatus] = useState<
    'CONNECTING' | 'SUBSCRIBED' | 'TIMED_OUT' | 'CHANNEL_ERROR' | 'CLOSED'
  >('CONNECTING');
  const [lastError, setLastError] = useState<Error | null>(null);
  const hadConnectionDropRef = useRef(false);

  // Store stable callback references
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onInsertRef = useRef(onInsert);
  onInsertRef.current = onInsert;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const onDeleteRef = useRef(onDelete);
  onDeleteRef.current = onDelete;
  const onReconnectRef = useRef(onReconnect);
  onReconnectRef.current = onReconnect;

  useEffect(() => {
    if (!enabled || !supabaseClient || !table) {
      setStatus('CLOSED');
      return;
    }

    let isMounted = true;
    nextChannelSequence += 1;
    const channelName = `realtime:${schema}:${table}:${filter || 'all'}:${Date.now()}:${nextChannelSequence}`;

    const channel = supabaseClient.channel(channelName) as RealtimeChannelLike<T>;

    const subscriptionConfig: {
      event: string;
      schema: string;
      table: string;
      filter?: string;
    } = {
      event,
      schema,
      table,
    };

    if (filter) {
      subscriptionConfig.filter = filter;
    }

    channel
      .on(
        'postgres_changes',
        subscriptionConfig,
        (payload: {
          eventType: 'INSERT' | 'UPDATE' | 'DELETE';
          new: T;
          old: Partial<T>;
          table: string;
          schema: string;
        }) => {
          if (!isMounted) return;

          const formattedPayload: RealtimePayload<T> = {
            eventType: payload.eventType,
            new: payload.new,
            old: payload.old,
            table: payload.table,
            schema: payload.schema,
          };

          onChangeRef.current?.(formattedPayload);

          if (payload.eventType === 'INSERT') {
            onInsertRef.current?.(payload.new);
          } else if (payload.eventType === 'UPDATE') {
            onUpdateRef.current?.(payload.new, payload.old);
          } else if (payload.eventType === 'DELETE') {
            onDeleteRef.current?.(payload.old);
          }
        }
      )
      .subscribe((subscriptionStatus: string, err?: Error) => {
        if (!isMounted) return;

        if (subscriptionStatus === 'SUBSCRIBED') {
          const recoveredFromDrop = hadConnectionDropRef.current;
          hadConnectionDropRef.current = false;
          setStatus('SUBSCRIBED');
          setLastError(null);
          if (recoveredFromDrop) {
            onReconnectRef.current?.();
          }
        } else if (subscriptionStatus === 'TIMED_OUT') {
          hadConnectionDropRef.current = true;
          setStatus('TIMED_OUT');
          setLastError(err || new Error('Realtime subscription timed out'));
        } else if (subscriptionStatus === 'CHANNEL_ERROR') {
          hadConnectionDropRef.current = true;
          setStatus('CHANNEL_ERROR');
          setLastError(err || new Error('Realtime channel error'));
        } else if (subscriptionStatus === 'CLOSED') {
          setStatus('CLOSED');
        }
      });

    return () => {
      isMounted = false;
      if (supabaseClient && channel) {
        (supabaseClient.removeChannel as (ch: unknown) => Promise<unknown>)(channel).catch(() => {
          // Silent cleanup catch
        });
      }
    };
  }, [supabaseClient, table, schema, filter, event, enabled]);

  return {
    status,
    isConnected: status === 'SUBSCRIBED',
    error: lastError,
  };
}
