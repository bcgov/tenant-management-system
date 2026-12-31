export type IdpType = 'idir' | 'bceidbusiness'

export class TMSConstants {
  public static readonly SERVICE_USER = 'TMS.SERVICE_USER'
  public static readonly TENANT_OWNER = 'TMS.TENANT_OWNER'
  public static readonly USER_ADMIN = 'TMS.USER_ADMIN'
  public static readonly IDIR_PROVIDER: IdpType = 'idir'
  public static readonly AZURE_IDIR_PROVIDER = 'azureidir'
  public static readonly BUSINESS_BCEID_PROVIDER: IdpType = 'bceidbusiness'
  public static readonly BCEID_BOTH_PROVIDER = 'bceidboth'
  public static readonly IDP_TYPES: IdpType[] = [
    TMSConstants.IDIR_PROVIDER,
    TMSConstants.BUSINESS_BCEID_PROVIDER,
  ]
  public static readonly TENANT_REQUEST_INVALID_STATUS =
    'TENANT_REQUEST_INVALID_STATUS'
  public static readonly TENANT_NAME_ALREADY_EXISTS =
    'TENANT_NAME_ALREADY_EXISTS'
  public static readonly HEADLESS_SERVICE_NOT_ALLOWED =
    'This connected service is not allowed to call CSTAR directly. Ask a CSTAR operations admin to enable it.'
  public static readonly HEADLESS_WEB_APP_ONLY =
    'This operation cannot be performed from a connected service. Log in to the CSTAR web app to do this.'
  public static readonly HEADLESS_IDIR_ONLY =
    'Only IDIR users can manage a tenant from a connected service.'
  public static readonly HEADLESS_SERVICE_USER_ROLE_ONLY =
    'People added from a connected service can only be given the Service User role. Use the CSTAR web app to give the Tenant Owner or User Admin role.'
  public static readonly HEADLESS_SERVICE_USERS_ONLY_REMOVED =
    'Only Service Users can be removed from a connected service. To remove a Tenant Owner or User Admin, use the CSTAR web app.'
  public static readonly HEADLESS_ADD_GROUPS_SEPARATELY =
    'When adding someone from a connected service, add them to groups one at a time using the add group member route.'
  public static readonly HEADLESS_SEARCH_TENANT_REQUIRED =
    'Searching from a connected service needs a tenant. Add tenantId to the request.'
  public static readonly HEADLESS_TENANT_MEMBER_REQUIRED =
    'You must be a member of this tenant to do this.'
  public static readonly SERVICE_ACCOUNT_NOT_ALLOWED =
    'This connected service is not allowed to call CSTAR with a service account. Ask a CSTAR operations admin to turn on headless access and service accounts for it.'
  public static readonly SERVICE_ACCOUNT_ROUTE_NOT_ALLOWED =
    "This request cannot be made with a service account. Service accounts can only list a tenant's groups and a group's members."
  public static readonly SERVICE_ACCOUNT_READ_ONLY =
    'Service accounts can only read data from CSTAR. Use a token for a signed-in user to make changes.'
  public static readonly SERVICE_ACCOUNT_ONLY =
    'Only service accounts can use this request. To see the members of a group as a signed-in user, get the group with expand=groupUsers.'
  public static readonly OPS_ADMIN_OVERRIDE = 'Ops admin override'
  public static readonly UNEXPECTED_ERROR =
    'Something went wrong in CSTAR. Try again in a few minutes. If it keeps happening, contact the CSTAR team.'
  public static readonly ROUTE_NOT_FOUND =
    'This route does not exist. Check the request method and path.'
  public static readonly REQUEST_BODY_NOT_JSON =
    'The request body is not valid JSON. Fix the JSON and send the request again.'
  public static readonly REQUEST_BODY_TOO_LARGE =
    'The request body is too large. Send a smaller request.'
  public static readonly REQUEST_BODY_UNREADABLE =
    'The request body could not be read. Check the body and its content type, then send the request again.'
  public static readonly GROUP_NOT_IN_TENANT =
    'This group does not exist in this tenant. Check the group ID and the tenant ID.'
}
