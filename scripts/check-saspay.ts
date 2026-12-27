import 'dotenv/config';
import {
  getSasPayConfig,
  saspayGetCountries,
  saspayGetMyRates,
  SasPayApiError,
} from '../server/saspayClient';

async function main() {
  const cfg = getSasPayConfig();
  console.log('=== Diagnostic configuration SasPay ===');
  console.log(`Hôte API          : ${cfg.baseUrlHost}`);
  console.log(`Clé API présente  : ${cfg.configured ? 'OUI' : 'NON'}`);
  console.log(`Environnement     : ${cfg.environment}`);
  console.log(`Secret webhook    : ${cfg.webhookSecretConfigured ? 'OUI' : 'NON'}`);
  console.log(`APP_URL configuré : ${cfg.appUrlConfigured ? cfg.appUrl : 'NON'}`);

  try {
    const countries = await saspayGetCountries();
    const count = Array.isArray(countries.data) ? countries.data.length : 'OK';
    console.log(`GET /countries/   : OK (${count})`);
  } catch (err) {
    const msg = err instanceof SasPayApiError ? `${err.status} ${err.code}: ${err.message}` : String(err);
    console.log(`GET /countries/   : ÉCHEC (${msg})`);
  }

  if (!cfg.configured) {
    console.log('GET /pricing/my-rates/ : IGNORÉ (SASPAY_API_KEY non définie)');
    console.log('\nRappel humain : configurez SASPAY_API_KEY, SASPAY_WEBHOOK_SECRET et APP_URL dans les secrets serveur.');
    return;
  }

  try {
    await saspayGetMyRates();
    console.log('GET /pricing/my-rates/ : OK');
  } catch (err) {
    const msg = err instanceof SasPayApiError ? `${err.status} ${err.code}: ${err.message}` : String(err);
    console.log(`GET /pricing/my-rates/ : ÉCHEC (${msg})`);
    process.exitCode = 1;
  }
}

void main();
