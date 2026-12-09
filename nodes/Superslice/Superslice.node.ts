import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError, sleepUnlessExecutionCancelled } from 'n8n-workflow';
import { api, defaultRelease, FINISHED, present, SLICERS } from './shared';

// Programmatic, not declarative: a slice is one upload (multipart from a binary item, or JSON with a URL)
// followed by polling until it finishes, which declarative routing can't express.

const presetList = (path: string, needsPrinter: boolean) =>
	async function (this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		const slicer = this.getCurrentNodeParameter('slicer') as string;
		const printer = this.getCurrentNodeParameter('printer') as string;
		if (!slicer || (needsPrinter && !printer)) return [];
		const release = await defaultRelease(this, slicer);
		const { data } = await api<{ data: Array<{ name: string; vendor?: string; unsupported?: string | null }> }>(
			this,
			'GET',
			`/v1/engines/${encodeURIComponent(release)}/${path}`,
			{ qs: needsPrinter ? { printer } : undefined },
		);
		return data.filter((p) => !p.unsupported).map((p) => ({ name: p.name, value: p.name, description: p.vendor }));
	};

/** A multipart body with the file and the settings, as POST /v1/slices takes them. */
function multipart(file: Buffer, filename: string, settings: IDataObject): { body: Buffer; type: string } {
	const boundary = `superslice${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
	const safeName = filename.replace(/["\r\n]/g, '_');
	const body = Buffer.concat([
		Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="request"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(settings)}\r\n`),
		Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safeName}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
		file,
		Buffer.from(`\r\n--${boundary}--\r\n`),
	]);
	return { body, type: `multipart/form-data; boundary=${boundary}` };
}

export class Superslice implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Superslice',
		name: 'superslice',
		icon: { light: 'file:../../icons/superslice.svg', dark: 'file:../../icons/superslice.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] === "get" ? "Get a slice" : "Slice a file"}}',
		description: 'Slice 3D files and get print prices and times',
		defaults: { name: 'Superslice' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'supersliceApi', required: true }],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Slice a File', value: 'slice', action: 'Slice a file', description: 'Slice a 3D file and get its price and print time' },
					{ name: 'Get a Slice', value: 'get', action: 'Get a slice', description: 'Get a slice by its ID' },
				],
				default: 'slice',
			},
			{
				displayName: 'Slice ID',
				name: 'sliceId',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'job_…',
				displayOptions: { show: { operation: ['get'] } },
			},
			{
				displayName: 'File Source',
				name: 'source',
				type: 'options',
				options: [
					{ name: 'Binary File', value: 'binary', description: 'A file from an earlier node, such as an email attachment or a download' },
					{ name: 'Link', value: 'url', description: 'A public link Superslice can download the file from' },
				],
				default: 'binary',
				required: true,
				displayOptions: { show: { operation: ['slice'] } },
			},
			{
				displayName: 'Input Binary Field',
				name: 'binaryPropertyName',
				type: 'string',
				default: 'data',
				required: true,
				hint: 'The name of the field that holds the STL or 3MF file',
				displayOptions: { show: { operation: ['slice'], source: ['binary'] } },
			},
			{
				displayName: 'File Link',
				name: 'fileUrl',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'https://example.com/bracket.stl',
				displayOptions: { show: { operation: ['slice'], source: ['url'] } },
			},
			{
				displayName: 'Slicer',
				name: 'slicer',
				type: 'options',
				options: SLICERS,
				default: 'bambu-studio',
				required: true,
				displayOptions: { show: { operation: ['slice'] } },
			},
			{
				displayName: 'Printer Name or ID',
				name: 'printer',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getPrinters', loadOptionsDependsOn: ['slicer'] },
				default: '',
				required: true,
				description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				displayOptions: { show: { operation: ['slice'] } },
			},
			{
				displayName: 'Process Name or ID',
				name: 'process',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getProcesses', loadOptionsDependsOn: ['slicer', 'printer'] },
				default: '',
				required: true,
				description: 'The quality and speed settings, such as layer height. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
				displayOptions: { show: { operation: ['slice'] } },
			},
			{
				displayName: 'Filament Name or ID',
				name: 'filament',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getFilaments', loadOptionsDependsOn: ['slicer', 'printer'] },
				default: '',
				required: true,
				description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				displayOptions: { show: { operation: ['slice'] } },
			},
			{
				displayName: 'Build Plate Name or ID',
				name: 'plateType',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getPlates', loadOptionsDependsOn: ['slicer', 'printer'] },
				default: '',
				description: 'Needed for printers that take more than one plate. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
				displayOptions: { show: { operation: ['slice'] } },
			},
			{
				displayName: 'Wait for Result',
				name: 'wait',
				type: 'boolean',
				default: true,
				required: true,
				description: 'Whether to wait until the slice finishes, so the output has the price and print time',
				displayOptions: { show: { operation: ['slice'] } },
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { operation: ['slice'] } },
				options: [
					{
						displayName: 'File Name',
						name: 'filename',
						type: 'string',
						default: '',
						placeholder: 'bracket.stl',
						description: 'With its extension. Only needed when the file or link has no name ending in .stl or .3mf.',
					},
					{
						displayName: 'Size (%)',
						name: 'scale',
						type: 'number',
						typeOptions: { minValue: 10, maxValue: 1000 },
						default: 100,
						description: 'The size to print at; 100 is the size the file was made at. Not available with Creality Print.',
					},
					{
						displayName: 'Timeout (Minutes)',
						name: 'timeoutMinutes',
						type: 'number',
						typeOptions: { minValue: 1, maxValue: 60 },
						default: 10,
						description: 'How long to wait for the slice before failing',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			getPrinters: presetList('printers', false),
			getProcesses: presetList('processes', true),
			getFilaments: presetList('filaments', true),
			async getPlates(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const slicer = this.getCurrentNodeParameter('slicer') as string;
				const printer = this.getCurrentNodeParameter('printer') as string;
				if (!slicer || !printer) return [];
				const release = await defaultRelease(this, slicer);
				const { data } = await api<{ data: string[] }>(this, 'GET', `/v1/engines/${encodeURIComponent(release)}/plate-types`, { qs: { printer } });
				return [{ name: 'Printer Default', value: '' }, ...data.map((p) => ({ name: p, value: p }))];
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				if (operation === 'get') {
					const slice = await api<IDataObject>(this, 'GET', `/v1/slices/${encodeURIComponent(this.getNodeParameter('sliceId', i) as string)}`);
					out.push({ json: present(slice), pairedItem: { item: i } });
					continue;
				}
				const options = this.getNodeParameter('options', i, {}) as { filename?: string; scale?: number; timeoutMinutes?: number };
				const plate = this.getNodeParameter('plateType', i, '') as string;
				const settings: IDataObject = {
					slicer: this.getNodeParameter('slicer', i),
					printer: this.getNodeParameter('printer', i),
					process: this.getNodeParameter('process', i),
					filament: this.getNodeParameter('filament', i),
					...(plate ? { plate_type: plate } : {}),
					...(options.scale && options.scale !== 100 ? { scale: options.scale } : {}),
				};
				let slice: IDataObject;
				if (this.getNodeParameter('source', i) === 'url') {
					const model: IDataObject = { source_url: this.getNodeParameter('fileUrl', i) };
					if (options.filename) model.filename = options.filename;
					slice = await api(this, 'POST', '/v1/slices', { body: { ...settings, model } });
				} else {
					const field = this.getNodeParameter('binaryPropertyName', i) as string;
					const meta = this.helpers.assertBinaryData(i, field);
					const filename = options.filename || meta.fileName || '';
					if (!/\.(stl|3mf)$/i.test(filename)) {
						throw new NodeOperationError(this.getNode(), `The file "${filename}" isn't an STL or 3MF. Set its name with the extension under Options → File Name.`, { itemIndex: i });
					}
					const { body, type } = multipart(await this.helpers.getBinaryDataBuffer(i, field), filename, settings);
					slice = await api(this, 'POST', '/v1/slices', { body, headers: { 'content-type': type } });
				}
				if (this.getNodeParameter('wait', i) as boolean) {
					const deadline = Date.now() + (options.timeoutMinutes ?? 10) * 60_000;
					while (!FINISHED.has(slice.status as string)) {
						if (Date.now() > deadline) throw new NodeOperationError(this.getNode(), `Slice ${slice.id} didn't finish in time. Get it later with Get a Slice.`, { itemIndex: i });
						await sleepUnlessExecutionCancelled(this, 3000);
						slice = await api(this, 'GET', `/v1/slices/${slice.id}`);
					}
					if (slice.status === 'failed') {
						const error = (slice.error ?? {}) as IDataObject;
						throw new NodeOperationError(this.getNode(), String(error.message ?? 'The slice failed'), { itemIndex: i, description: `Error code: ${error.code}` });
					}
				}
				out.push({ json: present(slice), pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// NodeOperationError keeps the message of the Superslice error it wraps.
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [out];
	}
}
