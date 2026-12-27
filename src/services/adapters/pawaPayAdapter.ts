import {
  PawaPayConfigState,
  PawaPayCorrespondentMapping,
  PawaPayPaymentIntent,
} from '../../types/enterprise';
import { CemacCountryCode, MobileOperatorId } from '../../types/kora';

export const PAWAPAY_CORRESPONDENTS: PawaPayCorrespondentMapping[] = [
  { countryCode: 'CM', operatorId: 'mtn', correspondentCode: 'MTN_MOMO_CMR', currency: 'XAF' },
  { countryCode: 'CM', operatorId: 'orange', correspondentCode: 'ORANGE_CMR', currency: 'XAF' },
  { countryCode: 'GA', operatorId: 'airtel', correspondentCode: 'AIRTEL_GAB', currency: 'XAF' },
  { countryCode: 'GA', operatorId: 'moov', correspondentCode: 'MOOV_GAB', currency: 'XAF' },
  { countryCode: 'CG', operatorId: 'mtn', correspondentCode: 'MTN_MOMO_COG', currency: 'XAF' },
  { countryCode: 'CG', operatorId: 'airtel', correspondentCode: 'AIRTEL_COG', currency: 'XAF' },
];

export function getPawaPayConfigState(): PawaPayConfigState {
  return {
    isConfigured: false,
    environment: 'unconfigured',
    supportedCountries: ['CM', 'GA', 'CG'],
  };
}

export function resolvePawaPayCorrespondent(
  countryCode: CemacCountryCode,
  operatorId: MobileOperatorId
): PawaPayCorrespondentMapping | null {
  return (
    PAWAPAY_CORRESPONDENTS.find(
      (c) => c.countryCode === countryCode && c.operatorId === operatorId
    ) || null
  );
}

export async function createUnconfiguredPaymentIntent(params: {
  userId: string;
  direction: 'deposit' | 'payout';
  amountXaf: number;
  countryCode: CemacCountryCode;
  operatorId: MobileOperatorId;
  msisdn: string;
}): Promise<PawaPayPaymentIntent> {
  const state = getPawaPayConfigState();
  if (!state.isConfigured) {
    throw new Error(
      'Passerelle PawaPay non configurée : aucun paiement réel ne peut être déclenché sans clés API serveur validées.'
    );
  }

  const correspondent = resolvePawaPayCorrespondent(params.countryCode, params.operatorId);
  if (!correspondent) {
    throw new Error('Correspondant PawaPay indisponible pour ce couple pays/opérateur.');
  }

  return {
    intentId: `INT-${Date.now()}`,
    userId: params.userId,
    direction: params.direction,
    amountXaf: Math.round(params.amountXaf),
    correspondent,
    msisdn: params.msisdn,
    status: 'REQUIRES_CONFIGURATION',
  };
}
