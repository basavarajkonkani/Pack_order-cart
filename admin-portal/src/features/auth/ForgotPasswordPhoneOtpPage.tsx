import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Paper,
  TextField,
  Button,
  Typography,
  Alert,
  InputAdornment,
  IconButton,
  CircularProgress,
  Link,
  Container,
  Stepper,
  Step,
  StepLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from '@mui/material';
import { Visibility, VisibilityOff, LocalShipping, CheckCircle } from '@mui/icons-material';
import {
  lookupAdminByPhone,
  sendAdminPhoneOtp,
  verifyAdminPhoneOtp,
  resetAdminPassword,
  validatePhoneFormat,
  normalizePhone,
  validatePasswordStrength,
} from './phoneRecoveryApi';

type Step = 'phone' | 'otp' | 'password' | 'success';

interface RecoveryState {
  phone: string;
  recoverySessionId: string;
  recoveryToken: string;
  expiresAt: number;
}

export default function ForgotPasswordPhoneOtpPage() {
  const navigate = useNavigate();

  // Current step
  const [step, setStep] = useState<Step>('phone');

  // Form fields
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // UI state
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Recovery state
  const [recovery, setRecovery] = useState<RecoveryState | null>(null);
  const [otpAttempts, setOtpAttempts] = useState(0);
  const [resendTimer, setResendTimer] = useState(0);
  const [passwordErrors, setPasswordErrors] = useState<string[]>([]);

  // Success dialog
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);

  // Handle resend timer
  useEffect(() => {
    if (resendTimer <= 0) return;
    const timer = setTimeout(() => setResendTimer((t) => t - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendTimer]);

  // Check session expiry
  useEffect(() => {
    if (!recovery) return;
    const timer = setInterval(() => {
      const now = Date.now();
      if (recovery.expiresAt <= now && step !== 'success') {
        setError('Session expired. Please start over.');
        setStep('phone');
        setRecovery(null);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [recovery, step]);

  // Phone validation
  const isPhoneValid = validatePhoneFormat(phone);

  // OTP validation
  const isOtpValid = otp.length === 6 && /^\d+$/.test(otp);

  // Password validation
  const isPasswordValid =
    password.length >= 8 && confirmPassword === password && passwordErrors.length === 0;

  // Handle phone submission
  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhoneValid) {
      setError('Enter a valid phone number');
      return;
    }

    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const normalizedPhone = normalizePhone(phone);
      console.log('[ForgotPasswordPhoneOtp] Looking up admin by phone:', normalizedPhone);

      const result = await lookupAdminByPhone(normalizedPhone);

      console.log('[ForgotPasswordPhoneOtp] Recovery session created:', result.recoverySessionId);

      setRecovery({
        phone: normalizedPhone,
        recoverySessionId: result.recoverySessionId,
        recoveryToken: '',
        expiresAt: result.expiresAt,
      });

      setInfo('Recovery session created. Click Send OTP to receive a code.');
      setStep('otp');
    } catch (err: any) {
      console.error('[ForgotPasswordPhoneOtp] Phone lookup failed:', err);
      const message = err.message || 'Failed to initiate recovery. Please try again.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  // Handle OTP send
  const handleSendOtp = async () => {
    if (!recovery) return;

    setError(null);
    setInfo(null);
    setSubmitting(true);
    setOtpAttempts(0);

    try {
      console.log('[ForgotPasswordPhoneOtp] Sending OTP for session:', recovery.recoverySessionId);

      await sendAdminPhoneOtp(recovery.recoverySessionId);

      console.log('[ForgotPasswordPhoneOtp] OTP sent successfully');

      setInfo('OTP sent to your phone. Enter it below.');
      setResendTimer(30);
      setOtp('');
    } catch (err: any) {
      console.error('[ForgotPasswordPhoneOtp] OTP send failed:', err);
      const message = err.message || 'Failed to send OTP. Please try again.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  // Handle OTP verification
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOtpValid || !recovery) {
      setError('Enter a valid 6-digit OTP');
      return;
    }

    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      console.log('[ForgotPasswordPhoneOtp] Verifying OTP for session:', recovery.recoverySessionId);

      const result = await verifyAdminPhoneOtp(recovery.recoverySessionId, otp);

      console.log('[ForgotPasswordPhoneOtp] OTP verified successfully');

      setRecovery((prev) => ({
        ...prev!,
        recoveryToken: result.recoveryToken,
        expiresAt: result.expiresAt,
      }));

      setInfo('OTP verified. Set your new password.');
      setStep('password');
      setOtp('');
    } catch (err: any) {
      console.error('[ForgotPasswordPhoneOtp] OTP verification failed:', err);
      const message = err.message || 'Invalid OTP. Please try again.';
      setError(message);
      setOtpAttempts((prev) => prev + 1);
    } finally {
      setSubmitting(false);
    }
  };

  // Handle password change
  const handlePasswordChange = (newPassword: string) => {
    setPassword(newPassword);
    const validation = validatePasswordStrength(newPassword);
    setPasswordErrors(validation.errors);
  };

  // Handle password reset
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPasswordValid || !recovery || !recovery.recoveryToken) {
      setError('Please fix password errors');
      return;
    }

    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      console.log('[ForgotPasswordPhoneOtp] Resetting password');

      await resetAdminPassword(recovery.recoveryToken, password);

      console.log('[ForgotPasswordPhoneOtp] Password reset successfully');

      setStep('success');
      setShowSuccessDialog(true);
    } catch (err: any) {
      console.error('[ForgotPasswordPhoneOtp] Password reset failed:', err);
      const message = err.message || 'Failed to reset password. Please try again.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  // Handle success dialog close
  const handleSuccessClose = () => {
    setShowSuccessDialog(false);
    navigate('/login', { replace: true });
  };

  // Handle back button
  const handleBack = () => {
    if (step === 'otp') {
      setStep('phone');
      setOtp('');
      setError(null);
      setInfo(null);
    } else if (step === 'password') {
      setStep('otp');
      setPassword('');
      setConfirmPassword('');
      setPasswordErrors([]);
      setError(null);
      setInfo(null);
    } else {
      navigate('/login', { replace: true });
    }
  };

  const getStepIndex = (): number => {
    switch (step) {
      case 'phone':
        return 0;
      case 'otp':
        return 1;
      case 'password':
        return 2;
      case 'success':
        return 3;
      default:
        return 0;
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'background.default',
        p: 2,
      }}
    >
      <Container maxWidth="sm">
        <Paper elevation={0} sx={{ p: 5, border: '1px solid', borderColor: 'divider' }}>
          {/* Header */}
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mb: 4, gap: 1 }}>
            <Box
              sx={{
                width: 56,
                height: 56,
                borderRadius: 2,
                bgcolor: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <LocalShipping sx={{ color: 'white', fontSize: 30 }} />
            </Box>
            <Typography variant="h5">Reset Password</Typography>
            <Typography variant="body2" color="text.secondary">
              Recover your admin account using your registered phone number
            </Typography>
          </Box>

          {/* Stepper */}
          <Stepper activeStep={getStepIndex()} sx={{ mb: 4 }}>
            <Step>
              <StepLabel>Phone</StepLabel>
            </Step>
            <Step>
              <StepLabel>OTP</StepLabel>
            </Step>
            <Step>
              <StepLabel>Password</StepLabel>
            </Step>
          </Stepper>

          {/* Alerts */}
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          {info && (
            <Alert severity="info" sx={{ mb: 2 }}>
              {info}
            </Alert>
          )}

          {/* Step 1: Phone Input */}
          {step === 'phone' && (
            <Box component="form" onSubmit={handlePhoneSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                label="Phone Number"
                type="tel"
                placeholder="+91 or 10-digit number"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setError(null);
                }}
                required
                fullWidth
                autoFocus
                helperText="Enter your registered phone number (e.g., +919876543210 or 9876543210)"
              />
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={submitting || !isPhoneValid}
                sx={{ mt: 2, height: 46 }}
              >
                {submitting ? <CircularProgress size={22} color="inherit" /> : 'Send OTP'}
              </Button>
              <Link
                component="button"
                type="button"
                underline="hover"
                onClick={() => navigate('/login', { replace: true })}
                sx={{ alignSelf: 'center', fontSize: 14 }}
              >
                Back to Sign In
              </Link>
            </Box>
          )}

          {/* Step 2: OTP Verification */}
          {step === 'otp' && recovery && (
            <Box component="form" onSubmit={handleVerifyOtp} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Enter the 6-digit code sent to {recovery.phone}
              </Typography>

              <TextField
                label="OTP Code"
                type="text"
                value={otp}
                onChange={(e) => {
                  const value = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtp(value);
                  setError(null);
                }}
                placeholder="000000"
                required
                fullWidth
                autoFocus
                slotProps={{
                  htmlInput: {
                    maxLength: 6,
                    inputMode: 'numeric',
                    autoComplete: 'one-time-code',
                  } as any,
                }}
              />

              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={submitting || !isOtpValid}
                sx={{ height: 46 }}
              >
                {submitting ? <CircularProgress size={22} color="inherit" /> : 'Verify OTP'}
              </Button>

              <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center', alignItems: 'center', mt: 2 }}>
                <Typography variant="body2" color="text.secondary">
                  Didn't receive code?
                </Typography>
                <Button
                  size="small"
                  onClick={handleSendOtp}
                  disabled={submitting || resendTimer > 0}
                  sx={{ textTransform: 'none', fontSize: 14 }}
                >
                  {resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend OTP'}
                </Button>
              </Box>

              {otpAttempts >= 2 && (
                <Alert severity="warning" sx={{ mt: 2 }}>
                  You have {3 - otpAttempts} attempt(s) remaining. Request a new OTP if you exceed the limit.
                </Alert>
              )}

              <Button
                variant="text"
                onClick={handleBack}
                sx={{ mt: 2 }}
              >
                Back
              </Button>
            </Box>
          )}

          {/* Step 3: New Password */}
          {step === 'password' && recovery && (
            <Box component="form" onSubmit={handleResetPassword} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                label="New Password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => handlePasswordChange(e.target.value)}
                required
                fullWidth
                autoFocus
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton onClick={() => setShowPassword((s) => !s)} edge="end" size="small">
                          {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />

              {passwordErrors.length > 0 && (
                <Box sx={{ bgcolor: 'error.light', p: 2, borderRadius: 1 }}>
                  <Typography variant="body2" sx={{ color: 'error.dark', fontWeight: 500, mb: 1 }}>
                    Password must include:
                  </Typography>
                  {passwordErrors.map((error, i) => (
                    <Typography key={i} variant="body2" sx={{ color: 'error.dark', display: 'flex', gap: 1 }}>
                      • {error}
                    </Typography>
                  ))}
                </Box>
              )}

              <TextField
                label="Confirm Password"
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setError(null);
                }}
                required
                fullWidth
                error={confirmPassword.length > 0 && confirmPassword !== password}
                helperText={confirmPassword.length > 0 && confirmPassword !== password ? 'Passwords do not match' : ''}
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          onClick={() => setShowConfirmPassword((s) => !s)}
                          edge="end"
                          size="small"
                        >
                          {showConfirmPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />

              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={submitting || !isPasswordValid}
                sx={{ mt: 2, height: 46 }}
              >
                {submitting ? <CircularProgress size={22} color="inherit" /> : 'Reset Password'}
              </Button>

              <Button
                variant="text"
                onClick={handleBack}
              >
                Back
              </Button>
            </Box>
          )}
        </Paper>
      </Container>

      {/* Success Dialog */}
      <Dialog open={showSuccessDialog} onClose={handleSuccessClose}>
        <DialogTitle sx={{ textAlign: 'center', pt: 3 }}>
          <CheckCircle sx={{ fontSize: 48, color: 'success.main', mb: 1, display: 'block', mx: 'auto' }} />
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ textAlign: 'center' }}>
            <Typography variant="h6" sx={{ mb: 1 }}>
              Password Reset Successful
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Your password has been updated. You can now sign in with your new password.
            </Typography>
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'center', pb: 2 }}>
          <Button onClick={handleSuccessClose} variant="contained">
            Sign In
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
