#import "RNSdk.h"

#import <CommonCrypto/CommonDigest.h>
#import <UIKit/UIKit.h>

static NSString *const KYCAIDDefaultsSuite = @"com.kycaid.sdk.react-native";
static NSString *const KYCAIDDeviceIdKey = @"device_id";
static NSString *const KYCAIDFingerprintPrefix = @"kycaid-sdk:";

@implementation RNSdk

RCT_EXPORT_MODULE()

// UIDevice belongs to the main thread, and one queue makes one device ID when two screens ask for the first one.
- (dispatch_queue_t)methodQueue
{
    return dispatch_get_main_queue();
}

RCT_EXPORT_METHOD(sampleMethod:(NSString *)stringArgument numberParameter:(nonnull NSNumber *)numberArgument callback:(RCTResponseSenderBlock)callback)
{
    // TODO: Implement some actually useful functionality
    callback(@[[NSString stringWithFormat: @"numberArgument: %@ stringArgument: %@", numberArgument, stringArgument]]);
}

// The system identifier leaves this method only as a hash. Without it the fingerprint comes from the device ID.
RCT_EXPORT_METHOD(getDeviceIdentity:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
    NSString *deviceId = [self deviceId];
    NSString *systemDeviceId = UIDevice.currentDevice.identifierForVendor.UUIDString;
    NSString *source = systemDeviceId.length > 0 ? systemDeviceId : deviceId;

    resolve(@{
        @"fingerprint": [self sha256Hex:[KYCAIDFingerprintPrefix stringByAppendingString:source]],
        @"deviceId": deviceId,
    });
}

// Random ID of this installation of the app. The API accepts it only in lowercase, and UUIDString is in uppercase.
- (NSString *)deviceId
{
    // A suite of its own: an app may clear its standard defaults when the user signs out.
    NSUserDefaults *defaults = [[NSUserDefaults alloc] initWithSuiteName:KYCAIDDefaultsSuite];
    NSString *deviceId = [defaults stringForKey:KYCAIDDeviceIdKey];

    if (deviceId.length == 0) {
        deviceId = NSUUID.UUID.UUIDString.lowercaseString;
        [defaults setObject:deviceId forKey:KYCAIDDeviceIdKey];
    }

    return deviceId;
}

- (NSString *)sha256Hex:(NSString *)value
{
    NSData *data = [value dataUsingEncoding:NSUTF8StringEncoding];
    unsigned char digest[CC_SHA256_DIGEST_LENGTH];
    CC_SHA256(data.bytes, (CC_LONG)data.length, digest);

    NSMutableString *hex = [NSMutableString stringWithCapacity:CC_SHA256_DIGEST_LENGTH * 2];
    for (int i = 0; i < CC_SHA256_DIGEST_LENGTH; i++) {
        [hex appendFormat:@"%02x", digest[i]];
    }

    return hex;
}

@end
