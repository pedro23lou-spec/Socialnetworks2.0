/**
 * Pix Key Validation and Auto-detection conforming to Central Bank of Brazil (BACEN) standards.
 */

export type DetectedPixType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random' | 'unknown';

/**
 * Validates CPF format and check digits (Bacen rule)
 */
export function isValidCPF(cpf: string): boolean {
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(digits.charAt(i), 10) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(digits.charAt(9), 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(digits.charAt(i), 10) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  return rev === parseInt(digits.charAt(10), 10);
}

/**
 * Validates CNPJ format and check digits (Bacen rule)
 */
export function isValidCNPJ(cnpj: string): boolean {
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  const b = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let n = 0;
  for (let i = 0; i < 12; i++) {
    n += parseInt(digits[i], 10) * b[i + 1];
  }
  n = 11 - (n % 11);
  n = n >= 10 ? 0 : n;
  if (parseInt(digits[12], 10) !== n) return false;

  n = 0;
  for (let i = 0; i <= 12; i++) {
    n += parseInt(digits[i], 10) * b[i];
  }
  n = 11 - (n % 11);
  n = n >= 10 ? 0 : n;
  return parseInt(digits[13], 10) === n;
}

/**
 * Validates Email format according to Bacen (max 77 chars)
 */
export function isValidEmail(email: string): boolean {
  if (email.length > 77) return false;
  const regex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return regex.test(email.trim());
}

/**
 * Validates Brazilian Phone format (+55DD9XXXXXXXX or DD9XXXXXXXX)
 */
export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  // With international prefix (+55): 13 digits (55 + DDD 2 digits + 9 + 8 digits)
  if (digits.length === 13 && digits.startsWith('55')) {
    const ddd = parseInt(digits.slice(2, 4), 10);
    return ddd >= 11 && ddd <= 99 && digits[4] === '9';
  }
  // Without +55: 11 digits (DDD 2 digits + 9 + 8 digits)
  if (digits.length === 11) {
    const ddd = parseInt(digits.slice(0, 2), 10);
    return ddd >= 11 && ddd <= 99 && digits[2] === '9';
  }
  return false;
}

/**
 * Validates EVP (Random Key / Chave Aleatória UUID v4 format)
 */
export function isValidRandomKey(key: string): boolean {
  const clean = key.trim();
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const generalUuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(clean) || generalUuidRegex.test(clean);
}

/**
 * Automatically detects Pix key type from user input
 */
export function autoDetectPixType(key: string): {
  type: DetectedPixType;
  isValid: boolean;
  label: string;
  formatted: string;
} {
  const clean = key.trim();
  if (!clean) {
    return { type: 'unknown', isValid: false, label: 'Não informada', formatted: '' };
  }

  // 1. Email check
  if (clean.includes('@')) {
    const valid = isValidEmail(clean);
    return {
      type: 'email',
      isValid: valid,
      label: 'E-mail',
      formatted: clean.toLowerCase(),
    };
  }

  // 2. Random key (EVP)
  if (clean.includes('-') && (clean.length === 36 || clean.length === 32)) {
    const valid = isValidRandomKey(clean);
    return {
      type: 'random',
      isValid: valid,
      label: 'Chave Aleatória (EVP)',
      formatted: clean.toLowerCase(),
    };
  }

  const digits = clean.replace(/\D/g, '');

  // 3. CNPJ check (14 digits)
  if (digits.length === 14 || clean.includes('/')) {
    const valid = isValidCNPJ(digits);
    const formatted = digits.length === 14
      ? digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
      : clean;
    return {
      type: 'cnpj',
      isValid: valid,
      label: 'CNPJ',
      formatted,
    };
  }

  // 4. Phone check (with +55 or 11 digits starting with mobile 9 after DDD)
  if (clean.startsWith('+') || (digits.length === 13 && digits.startsWith('55'))) {
    const valid = isValidPhone(digits);
    return {
      type: 'phone',
      isValid: valid,
      label: 'Celular',
      formatted: `+${digits}`,
    };
  }

  // 5. 11 digits: could be CPF or Cell Phone without +55
  if (digits.length === 11) {
    // If 3rd digit is 9 and valid CPF, prioritize CPF if formatted as CPF, else test both
    const isCpfValid = isValidCPF(digits);
    const isPhoneValid = isValidPhone(digits);

    if (clean.includes('.') || clean.includes('-')) {
      return {
        type: 'cpf',
        isValid: isCpfValid,
        label: 'CPF',
        formatted: digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'),
      };
    }

    if (clean.includes('(') || clean.includes(')')) {
      return {
        type: 'phone',
        isValid: isPhoneValid,
        label: 'Celular',
        formatted: digits.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3'),
      };
    }

    // Default to CPF if valid CPF
    if (isCpfValid) {
      return {
        type: 'cpf',
        isValid: true,
        label: 'CPF',
        formatted: digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'),
      };
    }

    if (isPhoneValid) {
      return {
        type: 'phone',
        isValid: true,
        label: 'Celular',
        formatted: `+55${digits}`,
      };
    }

    return {
      type: 'cpf',
      isValid: false,
      label: 'CPF / Celular (Inválido)',
      formatted: clean,
    };
  }

  return {
    type: 'unknown',
    isValid: false,
    label: 'Tipo Não Reconhecido',
    formatted: clean,
  };
}

/**
 * Builds standard Bacen Pix BR Code EMV string for static test/preview
 */
export function buildBacenPixPayload(params: {
  pixKey: string;
  merchantName: string;
  merchantCity?: string;
  amount?: number;
  txid?: string;
}): string {
  const { pixKey, merchantName, merchantCity = 'SAO PAULO', amount, txid = '***' } = params;

  const cleanKey = pixKey.trim();
  const cleanName = (merchantName || 'LOJA').normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 25).toUpperCase();
  const cleanCity = merchantCity.normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 15).toUpperCase();

  const formatField = (id: string, value: string): string => {
    const len = value.length.toString().padStart(2, '0');
    return `${id}${len}${value}`;
  };

  const gui = formatField('00', 'br.gov.bcb.pix');
  const keyField = formatField('01', cleanKey);
  const merchantAccount = formatField('26', `${gui}${keyField}`);

  const catCode = formatField('52', '0000');
  const currency = formatField('53', '986');
  const amountField = amount && amount > 0 ? formatField('54', amount.toFixed(2)) : '';
  const country = formatField('58', 'BR');
  const nameField = formatField('59', cleanName);
  const cityField = formatField('60', cleanCity);

  const txField = formatField('05', txid);
  const addData = formatField('62', txField);

  let raw = `000201${merchantAccount}${catCode}${currency}${amountField}${country}${nameField}${cityField}${addData}6304`;

  // CRC16-CCITT checksum calculation
  let crc = 0xFFFF;
  for (let i = 0; i < raw.length; i++) {
    crc ^= raw.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc = crc << 1;
      }
    }
  }
  const crcHex = (crc & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
  return `${raw}${crcHex}`;
}
