import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

type Context = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

export const SLICERS: INodePropertyOptions[] = [
	{ name: 'Bambu Studio', value: 'bambu-studio' },
	{ name: 'Creality Print', value: 'creality-print' },
	{ name: 'ElegooSlicer', value: 'elegoo-slicer' },
	{ name: 'OrcaSlicer', value: 'orca-slicer' },
	{ name: 'PrusaSlicer', value: 'prusa-slicer' },
];

/**
 * Calls the Superslice API with the node's credentials. Superslice errors are RFC 9457 problems whose
 * title says what to fix, so that becomes the error message.
 */
export async function api<T = IDataObject>(
	ctx: Context,
	method: IHttpRequestMethods,
	path: string,
	options: { qs?: IDataObject; body?: IDataObject | Buffer; headers?: IDataObject } = {},
): Promise<T> {
	const { apiUrl } = await ctx.getCredentials<{ apiUrl: string }>('supersliceApi');
	const response = await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'supersliceApi', {
		method,
		url: `${String(apiUrl).replace(/\/+$/, '')}${path}`,
		qs: options.qs,
		body: options.body,
		headers: options.headers,
		json: !Buffer.isBuffer(options.body),
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	});
	const status = response.statusCode as number;
	let data = response.body;
	if (typeof data === 'string' && data.startsWith('{')) data = JSON.parse(data);
	if (status >= 400) {
		const problem = (data ?? {}) as IDataObject;
		throw new NodeApiError(ctx.getNode(), problem as JsonObject, {
			message: String(problem.title ?? `Superslice answered ${status}`),
			httpCode: String(status),
		});
	}
	return data as T;
}

/** The release the organisation slices this slicer on when a request names none, so the lists show what a slice will use. */
export async function defaultRelease(ctx: ILoadOptionsFunctions, slicer: string): Promise<string> {
	const { data } = await api<{ data: Array<{ slicer: string; default_engine_release: string | null }> }>(ctx, 'GET', '/v1/slicers');
	const release = data.find((s) => s.slicer === slicer)?.default_engine_release;
	if (!release) throw new NodeApiError(ctx.getNode(), {}, { message: `Your organisation has no ${slicer} version turned on. Turn one on in the Superslice console.` });
	return release;
}

/**
 * The slice as the API returns it, plus two fields to put straight into an email or a sheet:
 * the total as a decimal string and the print time as hours and minutes.
 */
export function present(slice: IDataObject): IDataObject {
	const price = slice.price as { currency: string; total_minor: number } | null;
	const result = slice.result as { print_time_s: number } | null;
	const digits = price ? new Intl.NumberFormat('en', { style: 'currency', currency: price.currency }).resolvedOptions().maximumFractionDigits ?? 2 : 0;
	const minutes = result ? Math.round(result.print_time_s / 60) : null;
	return {
		...slice,
		price_total: price ? (price.total_minor / 10 ** digits).toFixed(digits) : null,
		print_time: minutes === null ? null : `${Math.floor(minutes / 60)} h ${minutes % 60} min`,
	};
}

export const FINISHED = new Set(['succeeded', 'failed']);
