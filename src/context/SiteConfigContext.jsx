import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { productService } from '../services/productService';

const SiteConfigContext = createContext({
  cms: {},
  collections: [],
  promotions: [],
  settings: {},
  reloadSiteConfig: () => {},
});

export function SiteConfigProvider({ children }) {
  const [config, setConfig] = useState({
    cms: {},
    collections: [],
    promotions: [],
    settings: {},
  });

  const reloadSiteConfig = useCallback(async () => {
    try {
      const data = await productService.getSiteConfig();
      setConfig({
        cms: data.cms || {},
        collections: data.collections || [],
        promotions: data.promotions || [],
        settings: data.settings || {},
      });
    } catch {
      // Preserve existing defaults gracefully on network errors
    }
  }, []);

  useEffect(() => {
    reloadSiteConfig();
  }, [reloadSiteConfig]);

  return (
    <SiteConfigContext.Provider value={{ ...config, reloadSiteConfig }}>
      {children}
    </SiteConfigContext.Provider>
  );
}

export function useSiteConfig() {
  return useContext(SiteConfigContext);
}
