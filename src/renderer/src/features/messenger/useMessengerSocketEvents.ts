import { useEffect, type MutableRefObject } from 'react';
import type { Socket } from 'socket.io-client';
import { getSocket } from '../../lib/socket';
import { useMessengerMessageSocketEvents } from './useMessengerMessageSocketEvents';
import { useMessengerCallSocketEvents } from './useMessengerCallSocketEvents';
import { useMessengerServerSocketEvents } from './useMessengerServerSocketEvents';
import type { MessengerSocketEventsOptions } from './useMessengerSocketEvents.types';
export type { CallState, IncomingCall } from './useMessengerSocketEvents.types';
export type { MessageStore, ChannelMessageStore } from './message-store';
export function useMessengerSocketEvents(options: MessengerSocketEventsOptions) {
  const { user, socketRef } = options;
  useEffect(() => {
    if (!user) return;
    const socket = getSocket();
    socketRef.current = socket;
    return () => { socketRef.current = null; };
  }, [user]);
  useMessengerMessageSocketEvents(options);
  useMessengerCallSocketEvents(options);
  useMessengerServerSocketEvents(options);
}
