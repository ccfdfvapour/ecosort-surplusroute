import { Component, type ErrorInfo, type ReactNode } from 'react'

export default class ErrorBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(_error:Error,_info:ErrorInfo){/* Do not log user content or provider credentials. */}
  render(){return this.state.failed?<main style={{padding:48}}><h1>Let’s start a fresh loop.</h1><p>The interface could not finish rendering. Your saved posts and receipts are still in the local database.</p><button className="button primary" onClick={()=>window.location.reload()}>Reload the application</button></main>:this.props.children}
}
