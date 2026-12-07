import { useEffect, useState } from 'react';
import { Button, Input, Modal } from '../../components/ui';
import { settleDialog, subscribeDialogs, type DialogRequest } from './dialogs';

export function DialogHost() {
  const [request, setRequest] = useState<DialogRequest | null>(null);
  const [text, setText] = useState('');
  useEffect(() => subscribeDialogs((next) => { setRequest(next); setText(''); }), []);
  if (!request) return null;
  const cancel = () => settleDialog(request, request.kind === 'confirm' ? false : null);
  const footer = request.kind === 'alert'
    ? <Button variant="primary" onClick={() => settleDialog(request)}>Понятно</Button>
    : <>
        <Button onClick={cancel}>Отмена</Button>
        <Button variant={request.kind === 'confirm' && request.danger ? 'danger' : 'primary'} onClick={() => settleDialog(request, request.kind === 'confirm' ? true : text)}>{request.confirmLabel}</Button>
      </>;
  return (
    <Modal title={request.title} onClose={cancel} footer={footer}>
      <p className="hr-dialog-message">{request.message}</p>
      {request.kind === 'prompt' && (
        <Input autoFocus value={text} placeholder={request.placeholder} onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') settleDialog(request, text); }} />
      )}
    </Modal>
  );
}
