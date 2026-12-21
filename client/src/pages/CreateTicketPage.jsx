import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert } from '../components/Alert.jsx';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Send } from 'lucide-react';
import { ticketsApi } from '../api/ticketsApi.js';

export function CreateTicketPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [type, setType] = useState('INCIDENT');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [validationError, setValidationError] = useState('');
  const mutation = useMutation({
    mutationFn: ticketsApi.create,
    onSuccess: async (response) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tickets', 'summary'] }),
        queryClient.invalidateQueries({ queryKey: ['tickets', 'list'] }),
      ]);
      navigate(`/tickets/${response.data.id}`, { replace: true, state: { created: true } });
    },
  });

  function submit(event) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    if (cleanTitle.length < 3 || cleanTitle.length > 150) {
      setValidationError('Title must be between 3 and 150 characters.');
      return;
    }
    if (cleanDescription.length < 10 || cleanDescription.length > 5000) {
      setValidationError('Description must be between 10 and 5000 characters.');
      return;
    }
    setValidationError('');
    mutation.mutate({ title: cleanTitle, description: cleanDescription, type });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link to="/tickets/mine" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-indigo-700"><ArrowLeft className="h-4 w-4" />Back to my tickets</Link>
      <div><p className="text-sm font-medium text-indigo-700">Employee support</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">Create a ticket</h1><p className="mt-2 text-sm leading-6 text-slate-600">Tell us what you need help with. The support team will review and route your request.</p></div>
      <form onSubmit={submit} className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
        {(validationError || mutation.error) && <Alert variant="error" title="Ticket not submitted">{validationError || mutation.error.message}</Alert>}
        <fieldset>
          <legend className="mb-2 block text-sm font-semibold text-slate-900">Request type</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <TypeOption value="INCIDENT" selected={type === 'INCIDENT'} onSelect={setType} title="Incident" description="Something is broken or not working as expected." />
            <TypeOption value="SERVICE_REQUEST" selected={type === 'SERVICE_REQUEST'} onSelect={setType} title="Service request" description="You need access, equipment, or a standard IT service." />
          </div>
        </fieldset>
        <div><label htmlFor="ticket-title" className="mb-1.5 block text-sm font-semibold text-slate-900">Title</label><input id="ticket-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={150} required placeholder="Summarize what you need help with" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100" /><p className="mt-1 text-xs text-slate-500">3 to 150 characters</p></div>
        <div><label htmlFor="ticket-description" className="mb-1.5 block text-sm font-semibold text-slate-900">Description</label><textarea id="ticket-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={5000} minLength={10} rows={7} required placeholder="Describe what happened, what you were trying to do, and any details that may help." className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm leading-6 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100" /><div className="mt-1 flex justify-between text-xs text-slate-500"><span>10 to 5000 characters</span><span>{description.length}/5000</span></div></div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4"><p className="max-w-md text-xs leading-5 text-slate-500">FlowDesk routes new requests to the service desk for review. Priority and assignment are handled by the support team.</p><button type="submit" disabled={mutation.isPending} className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-wait disabled:opacity-60"><Send className="h-4 w-4" />{mutation.isPending ? 'Submitting…' : 'Submit ticket'}</button></div>
      </form>
    </div>
  );
}

function TypeOption({ value, selected, onSelect, title, description }) {
  return <label className={`flex cursor-pointer gap-3 rounded-lg border p-3.5 transition-colors ${selected ? 'border-indigo-500 bg-indigo-50/70' : 'border-slate-200 hover:border-slate-300'}`}><input type="radio" name="ticket-type" value={value} checked={selected} onChange={() => onSelect(value)} className="mt-1 accent-indigo-700" /><span><span className="block text-sm font-semibold text-slate-900">{title}</span><span className="mt-0.5 block text-xs leading-5 text-slate-600">{description}</span></span></label>;
}
