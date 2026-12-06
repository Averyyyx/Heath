import { useEffect, type MutableRefObject } from 'react';
type Options = {
  composerRef: MutableRefObject<HTMLTextAreaElement | null>; channelComposerRef: MutableRefObject<HTMLTextAreaElement | null>;
  composerText: string; channelComposer: string; setComposerText: (value: string) => void; setChannelComposer: (value: string) => void;
};
export function useMessengerComposer({
  composerRef, channelComposerRef, composerText, channelComposer, setComposerText, setChannelComposer
}: Options) {
  useEffect(() => {
    const element = composerRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = Math.min(element.scrollHeight, 192) + 'px';
  }, [composerText]);
  useEffect(() => {
    const element = channelComposerRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = Math.min(element.scrollHeight, 192) + 'px';
  }, [channelComposer]);
  function insertCodeBlock(channel = false) {
    const ref = channel ? channelComposerRef : composerRef;
    const setter = channel ? setChannelComposer : setComposerText;
    const current = channel ? channelComposer : composerText;
    const element = ref.current;
    const start = element?.selectionStart ?? current.length;
    const end = element?.selectionEnd ?? current.length;
    const selected = current.slice(start, end);
    const wrapper = ['```', selected, '```'].join('\n');
    const next = current.slice(0, start) + wrapper + current.slice(end);
    setter(next);
    window.requestAnimationFrame(() => {
      if (!element) return;
      element.focus();
      const caret = start + wrapper.length;
      element.setSelectionRange(caret, caret);
    });
  }
  return { insertCodeBlock };
}
