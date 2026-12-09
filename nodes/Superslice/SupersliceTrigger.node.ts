import type { IDataObject, INodeExecutionData, INodeType, INodeTypeDescription, IPollFunctions } from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { api, FINISHED, present } from './shared';

/**
 * Polls the slice list for slices that finished since the last poll. Slices are listed newest first by id,
 * but finish in any order, so the cursor is the finish time, not the id.
 */
export class SupersliceTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Superslice Trigger',
		name: 'supersliceTrigger',
		icon: { light: 'file:../../icons/superslice.svg', dark: 'file:../../icons/superslice.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: 'Slice finished',
		description: 'Starts the workflow when a slice succeeds or fails',
		defaults: { name: 'Superslice Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'supersliceApi', required: true }],
		properties: [
			{
				displayName: 'Starts when a slice succeeds or fails, from the API, the console or a store plugin',
				name: 'notice',
				type: 'notice',
				default: '',
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const state = this.getWorkflowStaticData('node') as { since?: string };
		const { data } = await api<{ data: IDataObject[] }>(this, 'GET', '/v1/slices', { qs: { limit: 100 } });
		const finished = data.filter((s) => FINISHED.has(s.status as string) && s.finished_at);

		// A manual test shows the latest finished slice; an active workflow starts from now.
		if (this.getMode() === 'manual') return finished.length ? [[{ json: present(finished[0]) }]] : null;
		if (!state.since) {
			state.since = new Date().toISOString();
			return null;
		}
		const fresh = finished.filter((s) => (s.finished_at as string) > state.since!).reverse();
		if (!fresh.length) return null;
		state.since = fresh.reduce((max, s) => ((s.finished_at as string) > max ? (s.finished_at as string) : max), state.since);
		return [fresh.map((s) => ({ json: present(s) }))];
	}
}
