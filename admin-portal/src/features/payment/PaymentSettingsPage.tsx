/**
 * Payment Settings Page
 * 
 * Admin interface to configure payment gateway settings
 */

import { useState, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Switch,
  FormControlLabel,
  Button,
  Alert,
  Grid,
  Chip,
  Divider,
  FormHelperText,
} from '@mui/material';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

type PaymentGateway = 'manual' | 'razorpay' | 'stripe' | 'payu' | 'paytm' | 'phonepe' | 'cashfree' | 'instamojo';

interface PaymentConfig {
  gateway: PaymentGateway;
  enabled: boolean;
  testMode: boolean;
  apiKey?: string;
  apiSecret?: string;
  merchantId?: string;
  webhookSecret?: string;
  supportedMethods: string[];
  bankDetails?: {
    accountNumber: string;
    ifscCode: string;
    accountName: string;
    bankName: string;
  };
  upiId?: string;
}

const GATEWAY_OPTIONS = [
  { value: 'manual', label: 'Manual (UPI/Bank Transfer)', needsApi: false },
  { value: 'razorpay', label: 'Razorpay', needsApi: true },
  { value: 'stripe', label: 'Stripe', needsApi: true },
  { value: 'payu', label: 'PayU', needsApi: true },
  { value: 'paytm', label: 'Paytm', needsApi: true },
  { value: 'phonepe', label: 'PhonePe', needsApi: true },
  { value: 'cashfree', label: 'Cashfree', needsApi: true },
  { value: 'instamojo', label: 'Instamojo', needsApi: true },
];

const PAYMENT_METHODS = [
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Credit/Debit Card' },
  { value: 'netbanking', label: 'Net Banking' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'credit', label: 'Credit Terms' },
];

export default function PaymentSettingsPage() {
  const [config, setConfig] = useState<PaymentConfig>({
    gateway: 'manual',
    enabled: true,
    testMode: true,
    supportedMethods: ['upi', 'bank_transfer', 'credit'],
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const docRef = doc(db, 'settings', 'payment');
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        setConfig(docSnap.data() as PaymentConfig);
      }
    } catch (err: any) {
      setError('Failed to load payment settings');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(false);

    try {
      // Validate configuration
      const validation = validateConfig(config);
      if (!validation.valid) {
        setError(validation.errors.join(', '));
        setSaving(false);
        return;
      }

      await setDoc(doc(db, 'settings', 'payment'), config);
      setSuccess(true);

      setTimeout(() => setSuccess(false), 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to save payment settings');
    } finally {
      setSaving(false);
    }
  };

  const validateConfig = (cfg: PaymentConfig): { valid: boolean; errors: string[] } => {
    const errors: string[] = [];

    if (!cfg.gateway) {
      errors.push('Please select a payment gateway');
    }

    const selectedGateway = GATEWAY_OPTIONS.find((g) => g.value === cfg.gateway);
    if (selectedGateway?.needsApi && cfg.gateway !== 'manual') {
      if (!cfg.apiKey) errors.push('API Key is required');
      if (!cfg.apiSecret) errors.push('API Secret is required');
    }

    if (cfg.gateway === 'manual') {
      if (!cfg.upiId && !cfg.bankDetails?.accountNumber) {
        errors.push('Please provide either UPI ID or Bank Details');
      }
    }

    if (cfg.supportedMethods.length === 0) {
      errors.push('Please select at least one payment method');
    }

    return { valid: errors.length === 0, errors };
  };

  const selectedGatewayOption = GATEWAY_OPTIONS.find((g) => g.value === config.gateway);

  if (loading) {
    return <Typography>Loading payment settings...</Typography>;
  }

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" gutterBottom>
        Payment Settings
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {success && (
        <Alert severity="success" sx={{ mb: 2 }}>
          Payment settings saved successfully!
        </Alert>
      )}

      <Grid container spacing={3}>
        {/* Gateway Configuration */}
        <Grid size={{ xs: 12, md: 8 }}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Gateway Configuration
              </Typography>

              <Box sx={{ display: 'flex', gap: 2, mb: 3 }}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={config.enabled}
                      onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                    />
                  }
                  label="Enable Payment Gateway"
                />

                <FormControlLabel
                  control={
                    <Switch
                      checked={config.testMode}
                      onChange={(e) => setConfig({ ...config, testMode: e.target.checked })}
                    />
                  }
                  label="Test Mode"
                />
              </Box>

              <FormControl fullWidth sx={{ mb: 3 }}>
                <InputLabel>Payment Gateway</InputLabel>
                <Select
                  value={config.gateway}
                  label="Payment Gateway"
                  onChange={(e) => setConfig({ ...config, gateway: e.target.value as PaymentGateway })}
                >
                  {GATEWAY_OPTIONS.map((option) => (
                    <MenuItem key={option.value} value={option.value}>
                      {option.label}
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>
                  {config.testMode ? 'Using test environment' : 'Using production environment'}
                </FormHelperText>
              </FormControl>

              {selectedGatewayOption?.needsApi && config.gateway !== 'manual' && (
                <>
                  <TextField
                    fullWidth
                    label="API Key / Publishable Key"
                    value={config.apiKey || ''}
                    onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
                    sx={{ mb: 2 }}
                    helperText="Your gateway's public/publishable API key"
                  />

                  <TextField
                    fullWidth
                    label="API Secret / Secret Key"
                    type="password"
                    value={config.apiSecret || ''}
                    onChange={(e) => setConfig({ ...config, apiSecret: e.target.value })}
                    sx={{ mb: 2 }}
                    helperText="Keep this secret - never expose in client code"
                  />

                  {(config.gateway === 'payu' || config.gateway === 'paytm') && (
                    <TextField
                      fullWidth
                      label="Merchant ID"
                      value={config.merchantId || ''}
                      onChange={(e) => setConfig({ ...config, merchantId: e.target.value })}
                      sx={{ mb: 2 }}
                    />
                  )}

                  <TextField
                    fullWidth
                    label="Webhook Secret (Optional)"
                    type="password"
                    value={config.webhookSecret || ''}
                    onChange={(e) => setConfig({ ...config, webhookSecret: e.target.value })}
                    helperText="For verifying webhook signatures"
                  />
                </>
              )}

              {config.gateway === 'manual' && (
                <>
                  <Divider sx={{ my: 3 }} />
                  <Typography variant="subtitle1" gutterBottom>
                    Manual Payment Details
                  </Typography>

                  <TextField
                    fullWidth
                    label="UPI ID"
                    value={config.upiId || ''}
                    onChange={(e) => setConfig({ ...config, upiId: e.target.value })}
                    sx={{ mb: 3 }}
                    helperText="Your UPI ID for receiving payments"
                  />

                  <Typography variant="subtitle2" gutterBottom>
                    Bank Details (Optional)
                  </Typography>

                  <TextField
                    fullWidth
                    label="Account Holder Name"
                    value={config.bankDetails?.accountName || ''}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        bankDetails: { ...config.bankDetails!, accountName: e.target.value },
                      })
                    }
                    sx={{ mb: 2 }}
                  />

                  <TextField
                    fullWidth
                    label="Account Number"
                    value={config.bankDetails?.accountNumber || ''}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        bankDetails: { ...config.bankDetails!, accountNumber: e.target.value },
                      })
                    }
                    sx={{ mb: 2 }}
                  />

                  <Grid container spacing={2}>
                    <Grid size={{ xs: 6 }}>
                      <TextField
                        fullWidth
                        label="IFSC Code"
                        value={config.bankDetails?.ifscCode || ''}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            bankDetails: { ...config.bankDetails!, ifscCode: e.target.value },
                          })
                        }
                      />
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                      <TextField
                        fullWidth
                        label="Bank Name"
                        value={config.bankDetails?.bankName || ''}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            bankDetails: { ...config.bankDetails!, bankName: e.target.value },
                          })
                        }
                      />
                    </Grid>
                  </Grid>
                </>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Payment Methods */}
        <Grid size={{ xs: 12, md: 4 }}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Supported Payment Methods
              </Typography>

              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Select which payment methods are available to customers
              </Typography>

              {PAYMENT_METHODS.map((method) => (
                <FormControlLabel
                  key={method.value}
                  control={
                    <Switch
                      checked={config.supportedMethods.includes(method.value)}
                      onChange={(e) => {
                        const methods = e.target.checked
                          ? [...config.supportedMethods, method.value]
                          : config.supportedMethods.filter((m) => m !== method.value);
                        setConfig({ ...config, supportedMethods: methods });
                      }}
                    />
                  }
                  label={method.label}
                  sx={{ display: 'block', mb: 1 }}
                />
              ))}
            </CardContent>
          </Card>

          <Card sx={{ mt: 2 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Gateway Status
              </Typography>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Chip
                  label={config.enabled ? 'Enabled' : 'Disabled'}
                  color={config.enabled ? 'success' : 'default'}
                  size="small"
                />
                <Chip
                  label={config.testMode ? 'Test Mode' : 'Production'}
                  color={config.testMode ? 'warning' : 'success'}
                  size="small"
                />
                <Chip label={selectedGatewayOption?.label || 'Not Set'} size="small" />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Box sx={{ mt: 3, display: 'flex', gap: 2 }}>
        <Button variant="contained" onClick={handleSave} disabled={saving || !config.enabled}>
          {saving ? 'Saving...' : 'Save Settings'}
        </Button>

        <Button variant="outlined" onClick={loadConfig}>
          Reset
        </Button>
      </Box>
    </Box>
  );
}
