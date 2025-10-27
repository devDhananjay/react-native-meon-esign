import React, { useEffect, useState, useRef } from 'react';
import {
  StyleSheet,
  View,
  Platform,
  Text,
  Alert,
  TouchableOpacity,
  StatusBar,
  BackHandler,
  ActivityIndicator,
} from 'react-native';
import WebView from 'react-native-webview';

const MeonEsign = ({
  // Auth credentials (frontend se ayenge)
  username,
  password,
  
  // Document details (frontend se ayenge)
  name,
  documentName,
  email,
  mobile,
  reason = "Account Opening",
  daysToExpire = "1",
  coordinates, // Array of {page_number, x_coordinate, y_coordinate, height, width}
  documentData, // Base64 encoded PDF
  
  // Optional params
  webhook = "https://esignuat.meon.co.in/EsignServices/test_webhook",
  redirectUrl = "https://esignuat.meon.co.in/EsignServices/eSignDone",
  esignType = "EKYC",
  removePreviewPdf = false,
  needNameMatch = true,
  debit = false,
  percentageNameMatch = 80,
  needAadhaarMatch = true,
  aadhaarNumber = "3744",
  needGenderMatch = true,
  gender = "M",
  
  // Callbacks
  onSuccess,
  onError,
  onClose,
  
  // UI Customization
  customStyles = {},
  showHeader = true,
  headerTitle = 'E-Sign Process',
  baseURL = 'https://esignuat.meon.co.in/EsignServices',
}) => {
  const [isLoading, setIsLoading] = useState(true);
  const [webViewLoading, setWebViewLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [error, setError] = useState(null);
  const [webViewRendered, setWebViewRendered] = useState(false);
  const [esignUrl, setEsignUrl] = useState(null);
  const [token, setToken] = useState(null);
  const [signature, setSignature] = useState(null);
  const [processingStage, setProcessingStage] = useState('auth'); // auth -> esign -> complete

  const webViewRef = useRef(null);

  // Validate required props
  useEffect(() => {
    const validateProps = () => {
      if (!username || !password) {
        return 'Username and password are required';
      }
      if (!name || !email || !mobile) {
        return 'Name, email, and mobile are required';
      }
      if (!documentName || !documentData) {
        return 'Document name and document data (base64) are required';
      }
      if (!coordinates || !Array.isArray(coordinates) || coordinates.length === 0) {
        return 'Coordinates array is required';
      }
      return null;
    };

    const validationError = validateProps();
    if (validationError) {
      setError(validationError);
      onError?.(validationError);
      setIsLoading(false);
    } else {
      initializeEsign();
    }
  }, []);

  // Step 1: Authentication API
  const authenticateUser = async () => {
    try {
      console.log('[MeonEsign] Starting authentication...');
      setProcessingStage('auth');

      const response = await fetch(`${baseURL}/auth`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username,
          password,
        }),
      });

      const data = await response.json();

      if (data.status && data.signature) {
        console.log('[MeonEsign] Authentication successful');
        setSignature(data.signature);
        return data.signature;
      } else {
        throw new Error(data.message || 'Authentication failed');
      }
    } catch (err) {
      console.error('[MeonEsign] Authentication error:', err);
      throw err;
    }
  };

  // Step 2: Create E-Sign API
  const createEsignLink = async (authSignature) => {
    try {
      console.log('[MeonEsign] Creating e-sign link...');
      setProcessingStage('esign');

      const payload = {
        name,
        document_name: documentName,
        email,
        mobile,
        reason,
        days_to_expire: daysToExpire,
        coordinate: coordinates,
        webhook,
        redirect_url: redirectUrl,
        esign_type: esignType,
        remove_preview_pdf: removePreviewPdf,
        need_name_match: needNameMatch,
        debit,
        percentage_name_match: percentageNameMatch,
        need_aadhaar_match: needAadhaarMatch,
        aadhaar_number: aadhaarNumber,
        need_gender_match: needGenderMatch,
        gender,
        document_data: documentData,
      };

      const response = await fetch(`${baseURL}/create_esign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'signature': authSignature,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (data.success && data.esign_url) {
        console.log('[MeonEsign] E-sign link created successfully');
        setToken(data.token);
        setEsignUrl(data.esign_url);
        return data;
      } else {
        throw new Error(data.message || 'Failed to create e-sign link');
      }
    } catch (err) {
      console.error('[MeonEsign] E-sign creation error:', err);
      throw err;
    }
  };

  // Step 3: Get Signed PDF API
  const getSignedPdf = async () => {
    try {
      console.log('[MeonEsign] Fetching signed PDF...');
      setProcessingStage('complete');

      const response = await fetch(`${baseURL}/get_pdf_url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'signature': signature,
        },
        body: JSON.stringify({
          token: token,
          mobile: mobile,
        }),
      });

      const data = await response.json();

      if (data.Success && data.full_path) {
        console.log('[MeonEsign] Signed PDF retrieved successfully');
        return data;
      } else {
        throw new Error('Failed to retrieve signed PDF');
      }
    } catch (err) {
      console.error('[MeonEsign] Get PDF error:', err);
      throw err;
    }
  };

  // Initialize E-sign process
  const initializeEsign = async () => {
    try {
      setIsLoading(true);

      // Step 1: Authenticate
      const authSignature = await authenticateUser();

      // Step 2: Create e-sign link
      const esignData = await createEsignLink(authSignature);

      setIsLoading(false);
    } catch (err) {
      setError(err.message || 'Failed to initialize e-sign');
      onError?.(err.message);
      setIsLoading(false);
    }
  };

  // Handle hardware back button
  useEffect(() => {
    const onBackPress = () => {
      if (canGoBack && webViewRef.current && webViewRendered) {
        webViewRef.current.goBack();
        return true;
      }
      return false;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => backHandler.remove();
  }, [canGoBack, webViewRendered]);

  // WebView navigation handler
  const handleWebViewNavigationStateChange = async (navState) => {
    console.log('[MeonEsign] Navigation:', navState.url);

    setCanGoBack(navState.canGoBack);

    // Check if e-sign is completed (redirected to redirect_url)
    if (navState.url.includes('eSignDone') || navState.url.includes(redirectUrl)) {
      console.log('[MeonEsign] E-sign completed, fetching signed PDF...');
      
      try {
        const pdfData = await getSignedPdf();
        onSuccess?.({
          success: true,
          pdfUrl: pdfData.full_path,
          token: token,
          nameMismatchError: pdfData.name_mismatch_error,
          aadhaarMismatchError: pdfData.aadhaar_mismatch_error,
          genderMismatchError: pdfData.gender_mismatch_error,
        });
      } catch (err) {
        onError?.(err.message);
      }
    }

    return true;
  };

  const handleWebViewLoadStart = () => setWebViewLoading(true);
  
  const handleWebViewLoadEnd = () => {
    setWebViewLoading(false);
    setWebViewRendered(true);
  };

  const handleWebViewError = (event) => {
    console.error('[MeonEsign] WebView error:', event.nativeEvent);
    const errorMsg = 'Failed to load e-sign page';
    setError(errorMsg);
    onError?.(errorMsg);
    setWebViewLoading(false);
  };

  // Close handler
  const handleClose = () => {
    Alert.alert(
      'Close E-Sign',
      'Are you sure you want to close? Your progress will be lost.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Close',
          onPress: () => onClose?.(),
        },
      ]
    );
  };

  // Refresh handler
  const handleRefresh = () => {
    webViewRef.current?.reload();
  };

  // Render header
  const renderHeader = () => {
    if (!showHeader) return null;

    return (
      <View style={[styles.headerContainer, customStyles.header]}>
        <StatusBar barStyle="dark-content" backgroundColor="#fff" />
        
        <TouchableOpacity
          style={styles.headerButton}
          onPress={canGoBack && webViewRendered ? () => webViewRef.current?.goBack() : handleClose}
        >
          <Text style={styles.headerButtonText}>
            {canGoBack && webViewRendered ? '←' : '✕'}
          </Text>
        </TouchableOpacity>

        <Text style={[styles.headerTitle, customStyles.headerTitle]}>
          {headerTitle}
        </Text>

        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.headerButton} onPress={handleRefresh}>
            <Text style={styles.headerButtonText}>⟳</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerButton} onPress={handleClose}>
            <Text style={styles.headerButtonText}>✕</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // Render loading
  if (isLoading) {
    return (
      <View style={styles.loaderContainer}>
        <ActivityIndicator size="large" color="#0047AB" />
        <Text style={styles.loadingText}>
          {processingStage === 'auth' && 'Authenticating...'}
          {processingStage === 'esign' && 'Preparing e-sign...'}
          {processingStage === 'complete' && 'Processing...'}
        </Text>
      </View>
    );
  }

  // Render error
  if (error) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>Error</Text>
        <Text style={styles.errorMessage}>{error}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => {
          setError(null);
          initializeEsign();
        }}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Render WebView with e-sign URL
  if (!esignUrl) {
    return (
      <View style={styles.loaderContainer}>
        <ActivityIndicator size="large" color="#0047AB" />
        <Text style={styles.loadingText}>Loading e-sign...</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, customStyles.container]}>
      {renderHeader()}

      <View style={styles.webViewContainer}>
        {webViewLoading && (
          <View style={styles.webViewLoader}>
            <ActivityIndicator size="small" color="#0047AB" />
          </View>
        )}
        
        <WebView
          ref={webViewRef}
          source={{ uri: esignUrl }}
          style={styles.webView}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          onNavigationStateChange={handleWebViewNavigationStateChange}
          onLoadStart={handleWebViewLoadStart}
          onLoadEnd={handleWebViewLoadEnd}
          onError={handleWebViewError}
          originWhitelist={['*']}
          mixedContentMode="compatibility"
          thirdPartyCookiesEnabled={true}
          sharedCookiesEnabled={true}
          cacheEnabled={true}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    elevation: 2,
  },
  headerButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
    minWidth: 36,
    alignItems: 'center',
  },
  headerButtonText: {
    fontSize: 20,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    flex: 1,
    textAlign: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    gap: 8,
  },
  webViewContainer: {
    flex: 1,
    position: 'relative',
  },
  webView: {
    flex: 1,
    backgroundColor: '#fff',
  },
  webViewLoader: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 1000,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 15,
    padding: 8,
  },
  loaderContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  loadingText: {
    marginTop: 15,
    fontSize: 16,
    color: '#666',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 30,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },
  errorMessage: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 20,
  },
  retryButton: {
    backgroundColor: '#0047AB',
    paddingHorizontal: 30,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default MeonEsign;