import * as signalR from '@microsoft/signalr'
import { API_BASE_URL } from './apiClient'

export function createDisplayHubConnection(accessTokenFactory: () => string): signalR.HubConnection {
  return new signalR.HubConnectionBuilder()
    .withUrl(`${API_BASE_URL}/hubs/display`, {
      accessTokenFactory
    })
    .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
    .configureLogging(signalR.LogLevel.Warning)
    .build()
}
