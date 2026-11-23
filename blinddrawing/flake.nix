{
  description = "Blind Drawing - Android Party Game";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forEachSystem = f: nixpkgs.lib.genAttrs systems (system: f {
        pkgs = import nixpkgs {
          inherit system;
          config = {
            allowUnfree = true;
            android_sdk.accept_license = true;
          };
        };
      });
    in
    {
      devShells = forEachSystem ({ pkgs }:
        let
          androidComposition = pkgs.androidenv.composeAndroidPackages {
            buildToolsVersions = [ "34.0.0" ];
            platformVersions = [ "34" ];
            includeNDK = false;
            includeSystemImages = false;
            includeEmulator = false;
          };
          androidSdk = androidComposition.androidsdk;
        in
        {
          default = pkgs.mkShell {
            name = "blinddrawing-devshell";
            buildInputs = [
              androidSdk
              pkgs.jdk17
              pkgs.zip
            ];

            shellHook = ''
              export ANDROID_HOME="${androidSdk}/libexec/android-sdk"
              export ANDROID_SDK_ROOT="${androidSdk}/libexec/android-sdk"
              export JAVA_HOME="${pkgs.jdk17}"
              export PATH="$ANDROID_HOME/build-tools/34.0.0:$ANDROID_HOME/platform-tools:$JAVA_HOME/bin:$PATH"
            '';
          };
        }
      );
    };
}
