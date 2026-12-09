const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email) {
  return (
    typeof email === 'string' &&
    email.trim().length >= 5 &&
    email.trim().length <= 160 &&
    EMAIL_REGEX.test(email.trim())
  );
}

export function validatePasswordStrength(password) {
  if (typeof password !== 'string') {
    return 'Password is required.';
  }
  if (password.length < 8 || password.length > 128) {
    return 'Password must be between 8 and 128 characters.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }
  return null;
}

export function sanitizeText(value, maxLength = 500) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function validateRegistration(req, res, next) {
  const fullName = sanitizeText(req.body?.fullName, 100);
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  const password = req.body?.password;
  const confirmPassword = req.body?.confirmPassword;
  const agreeTerms = req.body?.agreeTerms;

  if (fullName.length < 2) {
    return res
      .status(400)
      .json({ error: 'Please enter your full name (at least 2 characters).' });
  }
  if (!isValidEmail(email)) {
    return res
      .status(400)
      .json({ error: 'Please enter a valid email address.' });
  }
  const pwError = validatePasswordStrength(password);
  if (pwError) {
    return res.status(400).json({ error: pwError });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }
  if (agreeTerms !== true) {
    return res
      .status(400)
      .json({ error: 'You must agree to the Terms and Conditions.' });
  }

  req.validated = { fullName, email, password };
  return next();
}

export function validateLogin(req, res, next) {
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  const password = req.body?.password;
  const rememberMe = Boolean(req.body?.rememberMe);

  if (!isValidEmail(email) || typeof password !== 'string' || !password) {
    return res
      .status(400)
      .json({ error: 'Please provide a valid email address and password.' });
  }

  req.validated = { email, password, rememberMe };
  return next();
}

export function validateOrderPayload(req, res, next) {
  const items = req.body?.items;
  const shipping = req.body?.shipping || {};

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res
      .status(400)
      .json({ error: 'Your cart must contain at least one valid item.' });
  }

  const normalizedItems = [];
  for (const item of items) {
    const productId = Number.parseInt(item?.productId, 10);
    const variantId = Number.parseInt(item?.variantId, 10) || null;
    const quantity = Number.parseInt(item?.quantity, 10);
    const selectedVariant = sanitizeText(item?.selectedVariant || '', 100);
    if (
      !Number.isFinite(productId) ||
      productId <= 0 ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > 25
    ) {
      return res
        .status(400)
        .json({ error: 'Invalid product or quantity in cart.' });
    }
    normalizedItems.push({ productId, variantId, quantity, selectedVariant });
  }

  const fullName = sanitizeText(shipping.fullName, 120);
  const email = sanitizeText(shipping.email, 160).toLowerCase();
  const contactPhone = sanitizeText(shipping.contactPhone, 40);
  const address = sanitizeText(shipping.address, 240);
  const barangay = sanitizeText(shipping.barangay, 120);
  const city = sanitizeText(shipping.city, 100);
  const province = sanitizeText(shipping.province, 100);
  const postalCode = sanitizeText(shipping.postalCode, 30);
  const country = sanitizeText(shipping.country, 80);
  const deliveryMethod = ['standard', 'express'].includes(req.body?.deliveryMethod)
    ? req.body.deliveryMethod
    : 'standard';
  const paymentMethod = ['cod', 'bank_transfer', 'sandbox_card'].includes(
    req.body?.paymentMethod
  )
    ? req.body.paymentMethod
    : 'cod';

  if (
    fullName.length < 2 ||
    !isValidEmail(email) ||
    address.length < 5 ||
    city.length < 2 ||
    postalCode.length < 2 ||
    country.length < 2
  ) {
    return res
      .status(400)
      .json({ error: 'Please complete all required customer and shipping fields.' });
  }

  req.validated = {
    items: normalizedItems,
    deliveryMethod,
    paymentMethod,
    shipping: {
      fullName,
      email,
      contactPhone,
      address,
      barangay,
      city,
      province,
      postalCode,
      country,
    },
  };
  return next();
}
