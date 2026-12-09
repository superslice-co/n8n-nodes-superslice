import type { IAuthenticateGeneric, Icon, ICredentialTestRequest, ICredentialType, INodeProperties } from 'n8n-workflow';

export class SupersliceApi implements ICredentialType {
	name = 'supersliceApi';

	displayName = 'Superslice API';

	icon: Icon = { light: 'file:../icons/superslice.svg', dark: 'file:../icons/superslice.dark.svg' };

	documentationUrl = 'https://docs.superslice.co/quickstart';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description: 'Create one in the Superslice console under API keys',
		},
		{
			displayName: 'API URL',
			name: 'apiUrl',
			type: 'string',
			default: 'https://api.superslice.co',
			description: 'Leave as it is unless Superslice gave you another address',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: { baseURL: '={{$credentials.apiUrl}}', url: '/v1/slicers' },
	};
}
