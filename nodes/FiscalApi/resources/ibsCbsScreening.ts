import type { INodeProperties } from 'n8n-workflow';
import { sendIbsCbsScreeningBody } from '../shared/transport';

const resource = ['ibsCbsScreening'];
const show = { resource, operation: ['screenProducer'] };

export const ibsCbsScreeningDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource } },
		options: [
			{
				name: 'Screen Producer',
				value: 'screenProducer',
				action: 'Screen a rural producer for IBS/CBS',
				description:
					'Get the IBS/CBS screening level (1 to 4) of a rural producer by CPF, with dated reasons, legal basis and questions to ask the producer. Not an official registration. Costs 20 credits.',
				routing: {
					request: { method: 'POST', url: '/api/triagem-ibs-cbs-produtor' },
					send: { preSend: [sendIbsCbsScreeningBody] },
				},
			},
		],
		default: 'screenProducer',
	},
	{
		displayName: 'CPF',
		name: 'cpf',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. 529.982.247-25',
		description: 'CPF of the rural producer, with or without punctuation. It goes in the request body, never in the URL.',
		displayOptions: { show },
	},
	{
		displayName: 'Purpose',
		name: 'purpose',
		type: 'options',
		options: [
			{
				name: 'Purchase From Producer',
				value: 'compra_de_produtor',
				description: 'You buy from the producer',
			},
			{
				name: 'Registration',
				value: 'cadastro',
				description: 'You are registering the producer',
			},
			{
				name: 'Sale of Inputs',
				value: 'venda_de_insumo',
				description: 'You sell inputs to the producer',
			},
		],
		default: 'compra_de_produtor',
		required: true,
		description: 'Why the screening is made. It is stored with the screening and does not change the result.',
		displayOptions: { show },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show },
		options: [
			{
				displayName: 'Name',
				name: 'nome',
				type: 'string',
				default: '',
				description: 'Name of the producer. Only confirms the name of the state registration.',
			},
			{
				displayName: 'Producer Declaration (JSON)',
				name: 'declaracao',
				type: 'json',
				default: '',
				description:
					'Declaration signed by the producer, as a JSON object with the API field names: modelo_versao, data (YYYY-MM-DD), ano, optou, receita_2024_acima_do_limite, acumulado_ano, integracao, tem_cnpj_pf and the optional ones. With it, level 1 brings the condition and its start date. Unknown fields are refused.',
			},
		],
	},
];
