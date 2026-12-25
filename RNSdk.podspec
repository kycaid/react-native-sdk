require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

# The version React Native itself needs: Xcode refuses to build the resource bundle for a version it no longer supports.
min_ios_version = defined?(min_ios_version_supported) ? min_ios_version_supported : "12.4"

Pod::Spec.new do |s|
  s.name         = "RNSdk"
  s.version      = package["version"]
  s.summary      = package["description"]

  s.homepage     = "https://github.com/kycaid/react-native-sdk"
  s.license      = "MIT"
  s.authors      = { "kycaid" => "info@kycaid.com" }
  s.platforms    = { :ios => min_ios_version, :tvos => min_ios_version }
  s.source       = { :git => "https://github.com/kycaid/react-native-sdk.git", :tag => "#{s.version}" }

  s.source_files = "ios/Sdk/**/*.{h,m,swift}"
  s.resource_bundles = { "RNSdk_privacy" => ["ios/PrivacyInfo.xcprivacy"] }
  s.dependency "React"
end