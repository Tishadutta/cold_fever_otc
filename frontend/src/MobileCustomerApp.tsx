import { useEffect } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import CustomerStorefront from './CustomerStorefront'

export default function MobileCustomerApp() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let removeListener: (() => void) | undefined
    void CapacitorApp.addListener('backButton', () => {
      if (window.location.pathname === '/shop' || window.location.pathname === '/') {
        CapacitorApp.exitApp()
      } else {
        window.history.back()
      }
    }).then(listener => { removeListener = () => { void listener.remove() } })
    return () => removeListener?.()
  }, [])

  return <CustomerStorefront customerOnlyApp />
}
